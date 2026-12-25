import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importThaqalayn } from '@hl/data';
import { localStorage, type Storage } from '@hl/storage';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';
import { sniffImage } from './routes/covers.js';

/* Covers over the Thaqalayn fixture books. The image is a TEST FIXTURE: a 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

let db: Db;
let close: () => Promise<void>;
let storage: Storage;
let app: FastifyInstance;
type Who = { cookie: string };
let reader: Who, reviewer: Who, admin: Who;
let book: { id: number; slug: string };

async function signUp(email: string, role: string): Promise<Who> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name: role },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  await db.execute(sql`update users set role = ${role} where id = ${res.json().user.id}`);
  return { cookie: `hl_session=${c.value}` };
}
const auth = (who?: Who) => (who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {});
function putCover(who: Who, id: number, fields: Record<string, string>, file?: Buffer) {
  const b = `----hl${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) =>
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  if (file)
    parts.push(
      Buffer.from(
        `--${b}\r\nContent-Disposition: form-data; name="file"; filename="c.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      file,
      Buffer.from('\r\n'),
    );
  parts.push(Buffer.from(`--${b}--\r\n`));
  return app.inject({
    method: 'PUT',
    url: `/v1/admin/books/${id}/cover`,
    headers: { 'content-type': `multipart/form-data; boundary=${b}`, ...auth(who) },
    payload: Buffer.concat(parts),
  });
}

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'covers' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  storage = localStorage(await mkdtemp(join(tmpdir(), 'hl-api-covers-')));
  app = await buildApp({
    env: loadEnv({ NODE_ENV: 'test', RATE_LIMIT_MAX: '10000', AUTH_RATE_LIMIT_MAX: '10000' }),
    db,
    logger: false,
    storage,
    meili: null,
  });
  reader = await signUp('reader@covers.test', 'reader');
  reviewer = await signUp('reviewer@covers.test', 'reviewer');
  admin = await signUp('admin@covers.test', 'admin');
  const [b] = (await db.execute(
    sql`select id, slug from books where status = 'published' order by id limit 1`,
  )) as unknown as { id: number; slug: string }[];
  book = { id: Number(b!.id), slug: b!.slug };
}, 240_000);

afterAll(async () => {
  await app?.close();
  await close?.();
});

describe('book covers', () => {
  it('recognises images by their bytes', () => {
    expect(sniffImage(PNG)?.mime).toBe('image/png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))?.ext).toBe(
      'jpg',
    );
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))?.ext).toBe('webp');
    expect(sniffImage(Buffer.from('%PDF-1.7 not an image'))).toBeNull();
  });

  it('only an admin can set a cover, and only with an image and a permission note', async () => {
    expect((await putCover(reviewer, book.id, { permission: 'Publisher' }, PNG)).statusCode).toBe(
      403,
    );
    const noNote = await putCover(admin, book.id, {}, PNG);
    expect(noNote.statusCode).toBe(400);
    const notImage = await putCover(
      admin,
      book.id,
      { permission: 'Publisher' },
      Buffer.from('%PDF-1.7 hello'),
    );
    expect(notImage.statusCode).toBe(400);
    expect(notImage.json().error.message).toMatch(/JPEG, PNG or WebP/);
    const [b] = (await db.execute(
      sql`select cover_r2_key from books where id = ${book.id}`,
    )) as unknown as { cover_r2_key: string | null }[];
    expect(b!.cover_r2_key).toBeNull();
  });

  it('shows an uploaded cover in the library and serves it; removing it brings back the generated one', async () => {
    const res = await putCover(
      admin,
      book.id,
      { permission: 'Scanned from our own copy; publisher allowed use by email [TEST]' },
      PNG,
    );
    expect(res.statusCode).toBe(200);
    const a = res.json();
    expect(a.coverUrl).toMatch(new RegExp(`^/v1/covers/${book.slug}-[0-9a-f]{16}\\.png$`));
    expect(a.coverPermission).toMatch(/publisher allowed/);

    const detail = (await app.inject({ url: `/v1/books/${book.slug}` })).json();
    expect(detail.coverUrl).toBe(a.coverUrl);
    const list = (await app.inject({ url: '/v1/books?limit=100' })).json();
    expect(list.items.find((x: { slug: string }) => x.slug === book.slug).coverUrl).toBe(
      a.coverUrl,
    );

    const img = await app.inject({ url: a.coverUrl });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toMatch(/immutable/);
    expect(img.rawPayload.equals(PNG)).toBe(true);

    // Only current covers are served: not other stored files, not other names.
    expect(
      (await app.inject({ url: `/v1/covers/${book.slug}-0000000000000000.png` })).statusCode,
    ).toBe(404);
    expect((await app.inject({ url: '/v1/covers/..%2Fpdfs%2Fx.pdf' })).statusCode).toBe(400);

    // A book that is not published shows its cover to reviewers and admins only.
    await db.execute(sql`update books set status = 'review' where id = ${book.id}`);
    expect((await app.inject({ url: a.coverUrl, headers: auth(reader) })).statusCode).toBe(404);
    const staff = await app.inject({ url: a.coverUrl, headers: auth(reviewer) });
    expect(staff.statusCode).toBe(200);
    expect(staff.headers['cache-control']).toBe('private, no-store');
    await db.execute(sql`update books set status = 'published' where id = ${book.id}`);

    // Replacing the cover deletes the old file.
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
    const again = (await putCover(admin, book.id, { permission: 'Publisher [TEST]' }, jpg)).json();
    expect(again.coverUrl).toMatch(/\.jpg$/);
    expect(await storage.get(a.coverUrl.replace('/v1/', ''))).toBeNull();

    const removed = await app.inject({
      method: 'DELETE',
      url: `/v1/admin/books/${book.id}/cover`,
      headers: auth(admin),
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json().coverUrl).toBeNull();
    expect((await app.inject({ url: `/v1/books/${book.slug}` })).json().coverUrl).toBeNull();
    expect((await app.inject({ url: again.coverUrl })).statusCode).toBe(404);

    const log = (await db.execute(
      sql`select action from audit_log where entity_type = 'book' and entity_id = ${book.id} order by id`,
    )) as unknown as { action: string }[];
    expect(log.map((x) => x.action)).toEqual(['book.cover', 'book.cover', 'book.cover.remove']);
  });
});
