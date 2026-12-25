import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import etag from '@fastify/etag';
import { responseCache } from './lib/cache.js';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { Db } from '@hl/db';
import { API_VERSION } from '@hl/shared';
import type { Env } from './env.js';
import { createGoogle, type GoogleProvider } from './auth/google.js';
import { createMailer, type Mailer } from './auth/mail.js';
import { authPlugin, SESSION_COOKIE } from './auth/plugin.js';
import { sha256 } from './auth/tokens.js';
import { ApiError } from './lib/errors.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { healthRoutes, type HealthCheck } from './routes/health.js';
import { libraryRoutes } from './routes/library.js';
import { coverRoutes } from './routes/covers.js';
import { quranRoutes } from './routes/quran.js';
import { searchRoutes } from './routes/search.js';
import { audioRoutes } from './routes/audio.js';
import { askRoutes } from './routes/ask.js';
import { dictionaryRoutes } from './routes/dictionary.js';
import { pushRoutes } from './routes/push.js';
import { contribRoutes } from './routes/contrib.js';
import { adminRoutes } from './routes/admin.js';
import { pdfRoutes } from './routes/pdf.js';
import { pdfAdminRoutes } from './routes/pdf-admin.js';
import multipart from '@fastify/multipart';
import { createStorage, type Storage } from '@hl/storage';
import {
  createAiProvider,
  createFallbackTts,
  createTtsProvider,
  type AiProvider,
  type TtsProvider,
} from '@hl/ai';
import type { JobQueue } from './lib/jobs.js';
import { createPushSender, type PushSender } from './notify/push.js';
import { Meilisearch } from 'meilisearch';
import { ErrorBody } from './schemas/common.js';

export interface AppDeps {
  env: Env;
  /** Content routes are registered only when a database is given. */
  db?: Db;
  /** Shared rate-limit store; in-memory when absent. */
  redis?: Redis;
  /** Named dependency checks used by /health (db, redis, ...). */
  checks?: Record<string, HealthCheck>;
  logger?: boolean;
  /** Defaults to SMTP when configured, else the dev console mailer. */
  mailer?: Mailer;
  /** Defaults to Google when configured, else the dev stand-in (never in production). */
  google?: GoogleProvider | null;
  /** Defaults to MEILI_HOST; null = Postgres fallback only. */
  meili?: Meilisearch | null;
  /** Defaults to VAPID web push when keys are set, else the dev sender (null in production). */
  push?: PushSender | null;
  /** Background job queue (BullMQ); admin actions that need workers answer 503 without it. */
  jobs?: JobQueue | null;
  /** File storage (R2/S3; a local directory in development). Defaults to the env configuration. */
  storage?: Storage | null;
  /** Defaults to Gemini when GEMINI_API_KEY is set, else the labelled dev fallback (null in production). */
  ai?: AiProvider | null;
  /** Defaults to TTS_PROVIDER (eSpeak NG dev voice outside production; null when off). */
  tts?: TtsProvider | null;
  /** The local engine tried when `tts` fails; defaults to Piper or eSpeak (see createFallbackTts). */
  ttsFallback?: TtsProvider | null;
}

export function meiliFromEnv(env: Env): Meilisearch | null {
  if (!env.MEILI_HOST) return null;
  // The API only needs a search key; the master key is tolerated outside production.
  const apiKey =
    env.MEILI_SEARCH_KEY || (env.NODE_ENV === 'production' ? undefined : env.MEILI_MASTER_KEY);
  return new Meilisearch({ host: env.MEILI_HOST, apiKey, timeout: 3000 });
}

const STATUS_CODE: Record<number, z.infer<typeof ErrorBody>['error']['code']> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'too_large',
  429: 'rate_limited',
  503: 'unavailable',
};

export async function buildApp({
  env,
  db,
  redis,
  checks = {},
  logger = true,
  mailer,
  google,
  meili,
  push,
  jobs = null,
  storage,
  ai,
  tts,
  ttsFallback,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: env.NODE_ENV === 'production' ? 'info' : 'debug' } : false,
    trustProxy: true,
    routerOptions: { ignoreTrailingSlash: true },
    genReqId: (req) =>
      (req.headers['x-request-id'] as string | undefined)?.slice(0, 64) ?? crypto.randomUUID(),
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });

  // One error shape everywhere: { error: { code, message, details?, requestId } }.
  app.setErrorHandler((err, req, reply) => {
    const send = (
      status: number,
      code: z.infer<typeof ErrorBody>['error']['code'],
      message: string,
      details?: unknown,
    ) =>
      reply.code(status).send({
        error: {
          code,
          message,
          ...(details === undefined ? {} : { details }),
          requestId: req.id,
        },
      });
    if (err instanceof ApiError) return send(err.statusCode, err.code, err.message, err.details);
    if (hasZodFastifySchemaValidationErrors(err))
      return send(
        400,
        'bad_request',
        'Invalid request',
        err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
      );
    if (isResponseSerializationError(err)) {
      req.log.error({ err, issues: err.cause.issues }, 'response failed schema');
      return send(500, 'internal', 'Internal error');
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500 && status !== 503) {
      req.log.error({ err }, 'unhandled error');
      return send(500, 'internal', 'Internal error');
    }
    return send(status, STATUS_CODE[status] ?? 'bad_request', (err as Error).message);
  });
  app.setNotFoundHandler((req, reply) =>
    reply.code(404).send({
      error: {
        code: 'not_found',
        message: `Route ${req.method} ${req.url.split('?')[0]} not found`,
        requestId: req.id,
      },
    }),
  );

  await app.register(helmet, {
    // The API serves JSON only; the docs page needs inline scripts and styles.
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Both are ignored over plain HTTP (with a console warning): sent below for HTTPS only.
    strictTransportSecurity: false,
    crossOriginOpenerPolicy: false,
  });
  app.addHook('onSend', async (req, reply) => {
    // trustProxy: req.protocol follows X-Forwarded-Proto from Caddy or the web proxy.
    if (req.protocol !== 'https') return;
    reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    reply.header('cross-origin-opener-policy', 'same-origin');
  });
  const origins = [
    env.WEB_URL,
    ...env.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  ];
  await app.register(cors, {
    origin: origins,
    credentials: true,
    maxAge: 86400,
    exposedHeaders: ['etag', 'x-request-id'],
  });
  await app.register(cookie);
  await app.register(etag, { weak: true });
  await app.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    ...(redis ? { redis, nameSpace: 'hl:rl:', skipOnError: true } : {}),
    // Health checks come from load balancers and must never be throttled.
    allowList: (req) => req.url === '/health',
    // Signed-in callers are limited per session (so a shared IP is not punished), others per IP.
    keyGenerator: (req) => {
      const bearer = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7)
        : undefined;
      const token = bearer?.split('.')[0] ?? (req.cookies?.[SESSION_COOKIE] as string | undefined);
      return token ? `t:${sha256(token).slice(0, 24)}` : `ip:${req.ip}`;
    },
    // Thrown as an ApiError so the error handler gives it the standard envelope.
    errorResponseBuilder: (_req, ctx) =>
      new ApiError(
        429,
        'rate_limited',
        `Too many requests; retry in ${Math.ceil(ctx.ttl / 1000)}s`,
      ),
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: `${env.APP_NAME} API`,
        version: '1.0.0',
        description: 'Public read API. Every content response carries its source and licence.',
      },
      servers: [{ url: '/' }],
      tags: [
        { name: 'library', description: 'Books, chapters, hadith, narrators and pages' },
        { name: 'quran', description: 'Quran text, translations and word-by-word' },
        { name: 'search', description: 'Keyword search with Arabic and Urdu normalisation' },
        {
          name: 'ask',
          description: 'Answers written only from retrieved library passages, with citations',
        },
        {
          name: 'audio',
          description: 'Narrations and synthetic speech with segment timings for follow-along',
        },
        {
          name: 'dictionary',
          description: 'Arabic word lookup: lemmas and roots (CAMeL Tools) and classical lexicons',
        },
        { name: 'duas', description: 'Duas and ziyarat' },
        { name: 'offline', description: 'Versioned downloadable packs' },
        { name: 'auth', description: 'Accounts, sessions and tokens' },
        {
          name: 'me',
          description: 'The signed-in reader: profile, bookmarks, notes, progress, sync',
        },
        {
          name: 'pdf',
          description:
            'PDF library: pages as images with their text (text layer or OCR, with a trust badge), in-book search, cached page translation',
        },
        {
          name: 'contribute',
          description: 'Corrections, translations and book requests from readers (reviewed first)',
        },
        {
          name: 'admin',
          description:
            'Review queues, licences, publishing, sync, users and audit (role-protected)',
        },
        { name: 'meta', description: 'Health and API info' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            description: 'Native clients: access token from /v1/auth/login with client=native',
          },
          cookieAuth: {
            type: 'apiKey',
            in: 'cookie',
            name: SESSION_COOKIE,
            description:
              'Web: httpOnly session cookie. Writes also need a same-site Origin or the header x-hl-csrf: 1',
          },
        },
      },
      // Public reads need no credentials; signed-in routes declare bearerAuth or cookieAuth.
      security: [],
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  await app.register(healthRoutes, { checks });

  await app.register(
    async (v1) => {
      v1.withTypeProvider<ZodTypeProvider>().get(
        '',
        {
          schema: {
            tags: ['meta'],
            operationId: 'getApiInfo',
            summary: 'API name and version',
            response: {
              200: z.object({ name: z.string(), version: z.string() }).meta({ id: 'ApiInfo' }),
            },
          },
        },
        async () => ({ name: env.APP_NAME, version: API_VERSION }),
      );
      v1.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
      if (db) {
        const cfg = {
          webUrl: env.WEB_URL.replace(/\/$/, ''),
          filesUrl: env.R2_PUBLIC_URL?.replace(/\/$/, '') ?? null,
          env: {
            ALLOW_NONCOMMERCIAL_SOURCES: env.ALLOW_NONCOMMERCIAL_SOURCES,
            NODE_ENV: env.NODE_ENV,
          },
        };
        const rc = responseCache(redis);
        // Any successful write by an editor or contributor may change what readers see: start a
        // new cache generation so nothing stale is served.
        v1.addHook('onResponse', async (req, reply) => {
          if (req.method === 'GET' || req.method === 'HEAD' || reply.statusCode >= 400) return;
          if (/^\/v1\/(admin|contrib)\//.test(req.url)) await rc.invalidate();
        });
        await v1.register(authPlugin, { db, env, origins });
        await v1.register(authRoutes, {
          db,
          env,
          mailer: mailer ?? createMailer(env, app.log),
          google: google === undefined ? createGoogle(env) : google,
        });
        await v1.register(meRoutes, { db, env });
        const pushSender = push === undefined ? createPushSender(env, app.log) : push;
        await v1.register(pushRoutes, { db, push: pushSender });
        let files = storage ?? null;
        if (storage === undefined)
          try {
            files = createStorage(env);
          } catch (e) {
            // Production without R2 settings: PDF features are off rather than the API down.
            app.log.warn({ err: e }, 'file storage not configured: PDF features are off');
          }
        const maxUploadBytes = env.PDF_UPLOAD_MAX_MB * 1024 * 1024;
        await v1.register(multipart, { limits: { fileSize: maxUploadBytes, files: 1 } });
        await v1.register(contribRoutes, { db, storage: files, maxUploadBytes });
        await v1.register(adminRoutes, { db, jobs, push: pushSender, storage: files });
        if (files) {
          await v1.register(coverRoutes, { db, storage: files });
          const reviewThreshold = Number(process.env.OCR_REVIEW_THRESHOLD ?? 0.85);
          await v1.register(pdfRoutes, {
            db,
            storage: files,
            ai: ai === undefined ? createAiProvider(env) : ai,
            env: cfg.env,
            aiDailyBudget: env.AI_DAILY_BUDGET,
            webUrl: cfg.webUrl,
          });
          await v1.register(audioRoutes, {
            db,
            storage: files,
            tts: tts === undefined ? createTtsProvider(env) : tts,
            ttsFallback:
              ttsFallback === undefined
                ? tts === undefined
                  ? createFallbackTts(env)
                  : null
                : ttsFallback,
            jobs: jobs ?? null,
            env: cfg.env,
            aiDailyBudget: env.AI_DAILY_BUDGET,
            maxUploadBytes,
          });
          await v1.register(pdfAdminRoutes, {
            db,
            storage: files,
            jobs: jobs ?? null,
            maxUploadBytes,
            reviewThreshold,
          });
        }
        await v1.register(libraryRoutes, { db, cfg, cache: rc });
        await v1.register(quranRoutes, { db, cfg });
        const searchEngine = meili === undefined ? meiliFromEnv(env) : meili;
        await v1.register(searchRoutes, {
          db,
          meili: searchEngine,
          indexPrefix: env.MEILI_INDEX_PREFIX,
          env: cfg.env,
        });
        await v1.register(dictionaryRoutes, {
          db,
          meili: searchEngine,
          indexPrefix: env.MEILI_INDEX_PREFIX,
          env: cfg.env,
        });
        await v1.register(askRoutes, {
          db,
          meili: searchEngine,
          indexPrefix: env.MEILI_INDEX_PREFIX,
          ai: ai === undefined ? createAiProvider(env) : ai,
          env: cfg.env,
          aiDailyBudget: env.AI_DAILY_BUDGET,
          rateLimit: env.ASK_RATE_LIMIT,
          settings: {
            minSimilarity: env.ASK_MIN_SIMILARITY,
            minCoverage: env.ASK_MIN_COVERAGE,
            maxPassages: 6,
          },
        });
      }
    },
    { prefix: `/${API_VERSION}` },
  );

  return app;
}
