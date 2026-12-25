import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** data/raw (gitignored): one folder per source, plus a manifest of checksums. */
export const RAW_DIR =
  process.env.RAW_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../raw');

/** Committed test fixtures (data/importers/__fixtures__), same path from source and from dist. */
export const FIXTURES_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../importers/__fixtures__',
);

export const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest('hex');

interface ManifestEntry {
  url: string;
  sha256: string;
  bytes: number;
  fetchedAt: string;
}

async function readManifest(source: string): Promise<Record<string, ManifestEntry>> {
  try {
    return JSON.parse(await readFile(join(RAW_DIR, source, 'manifest.json'), 'utf8'));
  } catch {
    return {};
  }
}

export interface FetchOptions {
  /** Download again even when a local copy exists. */
  refresh?: boolean;
  fetchImpl?: typeof fetch;
}

/**
 * Fetch once, own the copy (spec §5): downloads `url` into data/raw/<source>/<file> unless it is
 * already there, records its SHA-256 in manifest.json, and returns the bytes and checksum.
 */
export async function fetchRaw(
  source: string,
  file: string,
  url: string,
  opts: FetchOptions = {},
): Promise<{ body: Buffer; sha256: string; cached: boolean }> {
  const path = join(RAW_DIR, source, file);
  const manifest = await readManifest(source);
  if (!opts.refresh) {
    const exists = await stat(path).then(
      () => true,
      () => false,
    );
    if (exists) {
      const body = await readFile(path);
      const sum = sha256(body);
      const recorded = manifest[file]?.sha256;
      if (recorded && recorded !== sum) {
        throw new Error(`${source}/${file}: checksum mismatch with manifest (local file changed?)`);
      }
      return { body, sha256: sum, cached: true };
    }
  }
  const res = await (opts.fetchImpl ?? fetch)(url, {
    headers: { 'user-agent': 'hadith-library-importer/1.0' },
  });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const sum = sha256(body);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  manifest[file] = { url, sha256: sum, bytes: body.length, fetchedAt: new Date().toISOString() };
  await writeFile(join(RAW_DIR, source, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { body, sha256: sum, cached: false };
}

/** Stable combined checksum of several files (stored on sources.checksum). */
export const combinedChecksum = (sums: string[]) => sha256([...sums].sort().join('\n'));
