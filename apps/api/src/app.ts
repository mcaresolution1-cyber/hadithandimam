import Fastify, { type FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { API_VERSION } from '@hl/shared';
import type { Env } from './env.js';
import { healthRoutes, type HealthCheck } from './routes/health.js';

export interface AppDeps {
  env: Env;
  /** Named dependency checks used by /health (db, redis, ...). */
  checks?: Record<string, HealthCheck>;
  logger?: boolean;
}

export async function buildApp({
  env,
  checks = {},
  logger = true,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: env.NODE_ENV === 'production' ? 'info' : 'debug' } : false,
    trustProxy: true,
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: `${env.APP_NAME} API`, version: '1.0.0' },
      servers: [{ url: '/' }],
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  await app.register(healthRoutes, { checks });

  await app.register(
    async (v1) => {
      v1.get(
        '/',
        {
          schema: {
            tags: ['meta'],
            response: {
              200: {
                type: 'object',
                properties: { name: { type: 'string' }, version: { type: 'string' } },
              },
            },
          },
        },
        async () => ({ name: env.APP_NAME, version: API_VERSION }),
      );
      v1.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
    },
    { prefix: `/${API_VERSION}` },
  );

  return app;
}
