import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openApiDocument, serialize } from '../openapi.js';

export const OPENAPI_PATH = fileURLToPath(
  new URL('../../../../packages/api-client/openapi.json', import.meta.url),
);

await writeFile(OPENAPI_PATH, serialize(await openApiDocument()));
console.log(`wrote ${OPENAPI_PATH}`);
