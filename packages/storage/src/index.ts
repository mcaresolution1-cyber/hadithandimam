import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

/**
 * File storage for PDFs, page images and (later) audio. Cloudflare R2 in production, any S3
 * endpoint in development (SeaweedFS in infra/docker-compose.yml). Files are served through the
 * API after a licence check, never from a public bucket URL, so unpublished uploads stay private.
 */
export interface Storage {
  readonly kind: 's3' | 'local';
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Uploads a file from disk without reading it into memory (backups, large PDFs). */
  putFile(key: string, path: string, contentType: string): Promise<void>;
  /** null when the object does not exist. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

export interface StorageEnv {
  NODE_ENV?: string;
  S3_ENDPOINT?: string;
  S3_REGION?: string;
  S3_BUCKET?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  /** Local fallback directory (development and tests only). */
  STORAGE_DIR?: string;
}

/** Keys are plain relative paths: letters, digits, "-", "_", ".", "/"; no "..". */
export function assertKey(key: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) || key.includes('..') || key.includes('//'))
    throw new Error(`Invalid storage key: ${key}`);
  return key;
}

export const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export function s3Storage(env: Required<Pick<StorageEnv, 'S3_BUCKET'>> & StorageEnv): Storage {
  const client = new S3Client({
    region: env.S3_REGION || 'auto',
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
    },
  });
  const Bucket = env.S3_BUCKET;
  let ready: Promise<void> | null = null;
  // Development endpoints start empty; R2 buckets are created in the dashboard.
  const ensure = () =>
    (ready ??= client
      .send(new HeadBucketCommand({ Bucket }))
      .then(() => undefined)
      .catch(async (e: unknown) => {
        if (env.NODE_ENV === 'production') throw e;
        await client.send(new CreateBucketCommand({ Bucket }));
      }));
  return {
    kind: 's3',
    async put(key, body, contentType) {
      await ensure();
      await client.send(
        new PutObjectCommand({ Bucket, Key: assertKey(key), Body: body, ContentType: contentType }),
      );
    },
    async putFile(key, file, contentType) {
      await ensure();
      // A single PUT with a known length streams the file (S3 and R2 accept up to 5 GB).
      const { size } = await stat(file);
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: assertKey(key),
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
    },
    async get(key) {
      await ensure();
      try {
        const r = await client.send(new GetObjectCommand({ Bucket, Key: assertKey(key) }));
        return Buffer.from(await r.Body!.transformToByteArray());
      } catch (e) {
        if (e instanceof NoSuchKey || (e as { name?: string }).name === 'NoSuchKey') return null;
        throw e;
      }
    },
    async delete(key) {
      await ensure();
      await client.send(new DeleteObjectCommand({ Bucket, Key: assertKey(key) }));
    },
  };
}

/** Development and test fallback: files under a local directory. */
export function localStorage(dir: string): Storage {
  const root = resolve(dir);
  const path = (key: string) => {
    const p = resolve(join(root, assertKey(key)));
    if (!p.startsWith(root + sep)) throw new Error(`Invalid storage key: ${key}`);
    return p;
  };
  return {
    kind: 'local',
    async put(key, body) {
      const p = path(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, body);
    },
    async putFile(key, file) {
      const p = path(key);
      await mkdir(dirname(p), { recursive: true });
      await copyFile(file, p);
    },
    async get(key) {
      const p = path(key);
      try {
        await stat(p);
      } catch {
        return null;
      }
      return readFile(p);
    },
    async delete(key) {
      await rm(path(key), { force: true });
    },
  };
}

/**
 * S3/R2 when S3_ENDPOINT and S3_BUCKET are set. Otherwise a local directory outside production
 * (STORAGE_DIR, default data/storage); in production a missing configuration is an error.
 */
export function createStorage(env: StorageEnv = process.env): Storage {
  if (env.S3_ENDPOINT && env.S3_BUCKET) return s3Storage({ ...env, S3_BUCKET: env.S3_BUCKET });
  if (env.NODE_ENV === 'production')
    throw new Error('S3_ENDPOINT and S3_BUCKET must be set in production (Cloudflare R2)');
  return localStorage(env.STORAGE_DIR ?? resolve(process.cwd(), 'data/storage'));
}
