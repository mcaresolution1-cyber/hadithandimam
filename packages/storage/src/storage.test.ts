import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertKey, createStorage, localStorage, s3Storage } from './index.js';

describe('storage', () => {
  it('rejects keys that could escape the bucket or directory', () => {
    for (const k of ['../x', 'a/../b', '/abs', 'a//b', 'a b', ''])
      expect(() => assertKey(k)).toThrow();
    expect(assertKey('pdf/12/abc/p1.jpg')).toBe('pdf/12/abc/p1.jpg');
  });

  it('local fallback round-trips and reports missing files as null', async () => {
    const s = localStorage(await mkdtemp(join(tmpdir(), 'hl-storage-')));
    await s.put('a/b.txt', Buffer.from('hello'), 'text/plain');
    expect((await s.get('a/b.txt'))!.toString()).toBe('hello');
    await s.delete('a/b.txt');
    expect(await s.get('a/b.txt')).toBeNull();
    expect(await s.get('missing')).toBeNull();
    const file = join(await mkdtemp(join(tmpdir(), 'hl-file-')), 'f.bin');
    await writeFile(file, Buffer.from('from disk'));
    await s.putFile('c/f.bin', file, 'application/octet-stream');
    expect((await s.get('c/f.bin'))!.toString()).toBe('from disk');
  });

  it('uses S3 when configured, and refuses to fall back in production', () => {
    expect(createStorage({ S3_ENDPOINT: 'http://x', S3_BUCKET: 'b' }).kind).toBe('s3');
    expect(createStorage({ STORAGE_DIR: tmpdir() }).kind).toBe('local');
    expect(() => createStorage({ NODE_ENV: 'production' })).toThrow(/R2/);
  });

  it.skipIf(!process.env.S3_TEST_ENDPOINT)('round-trips through a live S3 endpoint', async () => {
    const s = s3Storage({ S3_ENDPOINT: process.env.S3_TEST_ENDPOINT, S3_BUCKET: 'hl-test' });
    await s.put('t/x.bin', new Uint8Array([1, 2, 3]), 'application/octet-stream');
    expect([...(await s.get('t/x.bin'))!]).toEqual([1, 2, 3]);
    await s.delete('t/x.bin');
    expect(await s.get('t/x.bin')).toBeNull();
    const file = join(await mkdtemp(join(tmpdir(), 'hl-file-')), 'f.bin');
    await writeFile(file, Buffer.alloc(3 * 1024 * 1024, 7));
    await s.putFile('t/big.bin', file, 'application/octet-stream');
    expect((await s.get('t/big.bin'))!.length).toBe(3 * 1024 * 1024);
    await s.delete('t/big.bin');
  });
});
