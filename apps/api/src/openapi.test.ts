import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { openApiDocument, serialize } from './openapi.js';

describe('OpenAPI document', () => {
  it('matches the committed copy used to generate @hl/api-client (run `pnpm api:openapi`)', async () => {
    const committed = await readFile(
      new URL('../../../packages/api-client/openapi.json', import.meta.url),
      'utf8',
    );
    expect(serialize(await openApiDocument())).toBe(committed);
  });

  it('gives every operation an id and a summary', async () => {
    const doc = (await openApiDocument()) as {
      paths: Record<string, Record<string, { operationId?: string; summary?: string }>>;
    };
    const ops = Object.values(doc.paths).flatMap((p) => Object.values(p));
    expect(ops.length).toBeGreaterThan(15);
    for (const op of ops) {
      expect(op.operationId).toBeTruthy();
      expect(op.summary).toBeTruthy();
    }
  });
});
