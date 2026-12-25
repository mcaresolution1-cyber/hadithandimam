import type { FastifyPluginAsync } from 'fastify';

export type HealthCheck = () => Promise<void>;

/** GET /health: liveness plus dependency checks. 503 when any dependency is down. */
export const healthRoutes: FastifyPluginAsync<{ checks: Record<string, HealthCheck> }> = async (
  app,
  { checks },
) => {
  app.get(
    '/health',
    {
      schema: {
        tags: ['meta'],
        operationId: 'getHealth',
        summary: 'Liveness and dependency checks',
      },
    },
    async (_req, reply) => {
      const results: Record<string, 'ok' | string> = {};
      await Promise.all(
        Object.entries(checks).map(async ([name, check]) => {
          try {
            await check();
            results[name] = 'ok';
          } catch (err) {
            results[name] = err instanceof Error ? err.message : 'error';
          }
        }),
      );
      const ok = Object.values(results).every((r) => r === 'ok');
      return reply.code(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', checks: results });
    },
  );
};
