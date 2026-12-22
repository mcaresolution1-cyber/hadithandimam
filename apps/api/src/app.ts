import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import etag from '@fastify/etag';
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
import { ApiError } from './lib/errors.js';
import { healthRoutes, type HealthCheck } from './routes/health.js';
import { libraryRoutes } from './routes/library.js';
import { quranRoutes } from './routes/quran.js';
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
}

const STATUS_CODE: Record<number, z.infer<typeof ErrorBody>['error']['code']> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  429: 'rate_limited',
};

export async function buildApp({
  env,
  db,
  redis,
  checks = {},
  logger = true,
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
    if (status >= 500) {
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
  await app.register(etag, { weak: true });
  await app.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    ...(redis ? { redis, nameSpace: 'hl:rl:', skipOnError: true } : {}),
    // Health checks come from load balancers and must never be throttled.
    allowList: (req) => req.url === '/health',
    errorResponseBuilder: (req, ctx) => ({
      statusCode: 429,
      error: {
        code: 'rate_limited',
        message: `Too many requests; retry in ${Math.ceil(ctx.ttl / 1000)}s`,
        requestId: req.id,
      },
    }),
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
        { name: 'duas', description: 'Duas and ziyarat' },
        { name: 'offline', description: 'Versioned downloadable packs' },
        { name: 'meta', description: 'Health and API info' },
      ],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
      // Public reads need no credentials; signed-in routes (milestone 6) declare bearerAuth.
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
        await v1.register(libraryRoutes, { db, cfg });
        await v1.register(quranRoutes, { db, cfg });
      }
    },
    { prefix: `/${API_VERSION}` },
  );

  return app;
}
