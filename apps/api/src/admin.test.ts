import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { FIXTURE_SOURCE, schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importGlossary, importThaqalayn } from '@hl/data';
import { buildApp } from './app.js';
import { devMailer } from './auth/mail.js';
import { loadEnv } from './env.js';
import { recordingJobs } from './lib/jobs.js';

/*
 * Admin, review queues and contributions over the importers' offline fixtures. Rows written here
 * are marked "[FIXTURE]".
 */
const env = loadEnv({
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  WEB_URL: 'http://web.test',
});
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let noJobs: FastifyInstance;
const jobs = recordingJobs();
type Who = { cookie: string; id: string };
let reader: Who, reader2: Who, reviewer: Who, admin: Who;
let hadithId: number;

async function signUp(
  a: FastifyInstance,
  email: string,
  name: string,
  role = 'reader',
): Promise<Who> {
  const res = await a.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  const id = res.json().user.id as string;
  await db.execute(sql`update users set role = ${role} where id = ${id}`);
  return { cookie: `hl_session=${c.value}`, id };
}
const call = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  who?: Who,
  payload?: object,
  a: FastifyInstance = app,
) =>
  a.inject({
    method,
    url: `/v1${url}`,
    headers: who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {},
    ...(payload ? { payload } : {}),
  });
const q = async <T>(query: ReturnType<typeof sql>) => (await db.execute(query)) as unknown as T[];

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'admin' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importGlossary(db);
  app = await buildApp({
    env,
    db,
    logger: false,
    push: null,
    mailer: devMailer(),
    meili: null,
    jobs,
  });
  noJobs = await buildApp({ env, db, logger: false, push: null, mailer: devMailer(), meili: null });
  reader = await signUp(app, 'reader@example.test', 'Amina [FIXTURE]');
  reader2 = await signUp(app, 'reader2@example.test', 'Bilal [FIXTURE]');
  reviewer = await signUp(app, 'reviewer@example.test', 'Reviewer [FIXTURE]', 'reviewer');
  admin = await signUp(app, 'admin@example.test', 'Admin [FIXTURE]', 'admin');
  const [h] = await q<{ id: number }>(sql`select h.id from hadith h join translations t
    on t.entity_type = 'hadith' and t.entity_id = h.id and t.lang = 'en' order by h.id limit 1`);
  hadithId = Number(h!.id);
});
afterAll(async () => {
  await app?.close();
  await noJobs?.close();
  await close?.();
});

describe('role checks', () => {
  it('admin routes need a role; reviewer is below admin', async () => {
    expect((await call('GET', '/admin/stats')).statusCode).toBe(401);
    expect((await call('GET', '/admin/stats', reader)).statusCode).toBe(403);
    expect((await call('GET', '/admin/translations', reader)).statusCode).toBe(403);
    const stats = await call('GET', '/admin/stats', reviewer);
    expect(stats.statusCode).toBe(200);
    expect(stats.headers['cache-control']).toBe('private, no-store');
    expect(stats.json().hadith).toBeGreaterThan(0);
    for (const url of [
      '/admin/users',
      '/admin/sources',
      '/admin/books',
      '/admin/audit',
      '/admin/sync-diffs',
      '/admin/ai-jobs',
    ])
      expect([url, (await call('GET', url, reviewer)).statusCode]).toEqual([url, 403]);
    expect((await call('GET', '/admin/users', admin)).statusCode).toBe(200);
  });

  it('cookie writes need the CSRF header or a same-site origin', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/v1/admin/glossary',
      headers: { cookie: reviewer.cookie, origin: 'https://evil.example' },
      payload: { termAr: 'x' },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('translation review', () => {
  let draftId: number;
  beforeAll(async () => {
    const [t] = await q<{
      id: number;
    }>(sql`insert into translations (entity_type, entity_id, lang, text, translator,
      origin, model, glossary_version, review_status)
      values ('hadith', ${hadithId}, 'ur', '[FIXTURE] مسودہ', 'Machine translation (m)', 'machine', 'm', 'g-x', 'pending')
      returning id`);
    draftId = Number(t!.id);
  });

  it('lists drafts with the Arabic and where they belong', async () => {
    const res = await call('GET', '/admin/translations?lang=ur', reviewer);
    expect(res.statusCode).toBe(200);
    const item = res.json().items.find((i: { id: number }) => i.id === draftId);
    expect(item).toMatchObject({
      origin: 'machine',
      reviewStatus: 'pending',
      devFallback: false,
      context: { book: 'al-kafi' },
    });
    expect(item.arabic.length).toBeGreaterThan(20);
  });

  it('approves with edits, credits the reviewer, audits and reindexes', async () => {
    const res = await call('POST', `/admin/translations/${draftId}/review`, reviewer, {
      action: 'approve',
      text: '[FIXTURE] نظرثانی شدہ ترجمہ',
    });
    expect(res.json()).toMatchObject({
      reviewStatus: 'approved',
      text: '[FIXTURE] نظرثانی شدہ ترجمہ',
    });
    const h = (await call('GET', `/hadith/${hadithId}?lang=ur,en`)).json();
    const ur = h.translations.find((t: { lang: string }) => t.lang === 'ur');
    expect(ur.label.kind).toBe('machine_approved');
    expect(ur.reviewedBy.name).toBe('Reviewer [FIXTURE]');
    const en = h.translations.find((t: { lang: string }) => t.lang === 'en');
    expect(en.reviewedBy).toBeNull();
    const [a] = await q<{ action: string; after: { edited: boolean } }>(
      sql`select action, after from audit_log where entity_type = 'translation' and entity_id = ${String(draftId)}`,
    );
    expect(a).toMatchObject({ action: 'translation.approved', after: { edited: true } });
    expect(jobs.added).toContainEqual({
      queue: 'reindex',
      name: 'after-review',
      data: { book: 'al-kafi' },
    });
  });

  it('refuses published translations and unedited dev placeholders', async () => {
    const [pub] = await q<{ id: number }>(
      sql`select id from translations where origin = 'published' limit 1`,
    );
    expect(
      (await call('POST', `/admin/translations/${pub!.id}/review`, reviewer, { action: 'reject' }))
        .statusCode,
    ).toBe(409);
    const [dev] = await q<{
      id: number;
    }>(sql`insert into translations (entity_type, entity_id, lang, text, translator,
      origin, model, review_status) values ('hadith', ${hadithId}, 'ur', '[DEV FALLBACK] x', 'Machine translation (dev-fallback)',
      'machine', 'dev-fallback', 'pending') returning id`);
    expect(
      (await call('POST', `/admin/translations/${dev!.id}/review`, reviewer, { action: 'approve' }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await call('POST', `/admin/translations/${dev!.id}/review`, reviewer, { action: 'reject' })
      ).json().reviewStatus,
    ).toBe('rejected');
  });
});

describe('submissions', () => {
  let tr: string, fix: string, arabic: string, machineId: number;
  it('readers suggest translations and corrections; unknown targets are 404', async () => {
    expect(
      (await call('POST', '/submissions', undefined, { kind: 'book', title: 'x' })).statusCode,
    ).toBe(401);
    const a = await call('POST', '/submissions', reader, {
      kind: 'translation',
      entityType: 'hadith',
      entityId: hadithId,
      lang: 'ur',
      text: '[FIXTURE] قاری کا ترجمہ',
    });
    expect(a.statusCode).toBe(201);
    expect(a.json()).toMatchObject({ status: 'pending', kind: 'translation' });
    tr = a.json().id;
    const [m] = await q<{
      id: number;
    }>(sql`insert into translations (entity_type, entity_id, lang, text, translator,
      origin, model, review_status) values ('hadith', ${hadithId}, 'en', '[FIXTURE] machine draft', 'Machine translation (m)',
      'machine', 'm', 'pending') returning id`);
    machineId = Number(m!.id);
    fix = (
      await call('POST', '/submissions', reader, {
        kind: 'correction',
        entityType: 'translation',
        entityId: machineId,
        field: 'translation',
        suggested: '[FIXTURE] corrected draft',
      })
    ).json().id;
    arabic = (
      await call('POST', '/submissions', reader, {
        kind: 'correction',
        entityType: 'hadith',
        entityId: hadithId,
        field: 'arabic',
        suggested: '[FIXTURE] نص',
      })
    ).json().id;
    expect(
      (
        await call('POST', '/submissions', reader, {
          kind: 'correction',
          entityType: 'hadith',
          entityId: 999999999,
          field: 'other',
          suggested: 'x',
        })
      ).statusCode,
    ).toBe(404);
    expect((await call('GET', '/me/submissions', reader)).json().items).toHaveLength(3);
    const queue = (await call('GET', '/admin/submissions', reviewer)).json().items;
    expect(queue.map((s: { id: string }) => s.id)).toEqual([tr, fix, arabic]);
    expect(queue[1].current).toBe('[FIXTURE] machine draft');
    expect(queue[2].arabic.length).toBeGreaterThan(20);
  });

  it('approval publishes a credited community translation and notifies the reader', async () => {
    const res = await call('POST', `/admin/submissions/${tr}/decision`, reviewer, {
      action: 'approve',
      note: 'Thanks',
    });
    expect(res.json()).toEqual({ status: 'approved', applied: true });
    const h = (await call('GET', `/hadith/${hadithId}?lang=ur`)).json();
    const community = h.translations.find((t: { origin: string }) => t.origin === 'community');
    expect(community).toMatchObject({
      translator: 'Amina [FIXTURE]',
      reviewStatus: 'approved',
      label: { kind: 'community' },
    });
    const [n] = await q<{ type: string; payload: { title: string } }>(
      sql`select type, payload from notifications where user_id = ${reader.id}`,
    );
    expect(n).toMatchObject({
      type: 'submission',
      payload: { title: 'Your suggestion was approved' },
    });
    expect(
      (await call('POST', `/admin/submissions/${tr}/decision`, reviewer, { action: 'reject' }))
        .statusCode,
    ).toBe(409);
  });

  it('corrections to drafts are applied; Arabic corrections are accepted for an editor', async () => {
    expect(
      (
        await call('POST', `/admin/submissions/${fix}/decision`, reviewer, { action: 'approve' })
      ).json().applied,
    ).toBe(true);
    const [t] = await q<{ text: string; review_status: string }>(
      sql`select text, review_status from translations where id = ${machineId}`,
    );
    expect(t).toEqual({ text: '[FIXTURE] corrected draft', review_status: 'approved' });
    expect(
      (
        await call('POST', `/admin/submissions/${arabic}/decision`, reviewer, { action: 'approve' })
      ).json().applied,
    ).toBe(false);
    const [h] = await q<{ text_ar_full: string }>(
      sql`select text_ar_full from hadith where id = ${hadithId}`,
    );
    expect(h!.text_ar_full).not.toContain('[FIXTURE]');
  });
});

describe('book requests', () => {
  let id: string;
  it('one vote per reader; same title joins the existing request', async () => {
    const a = await call('POST', '/requests', reader, {
      title: '[FIXTURE] Kitab al-Ghayba',
      author: 'al-Nu‘mani',
    });
    expect(a.statusCode).toBe(201);
    expect(a.json()).toMatchObject({ votes: 1, voted: true });
    id = a.json().id;
    expect((await call('POST', `/requests/${id}/vote`, reader)).json().votes).toBe(1);
    const b = await call('POST', '/requests', reader2, { title: '[fixture] kitab al-ghayba' });
    expect(b.json()).toMatchObject({ id, votes: 2, voted: true });
    expect((await call('DELETE', `/requests/${id}/vote`, reader2)).json()).toMatchObject({
      votes: 1,
      voted: false,
    });
    const pub = await call('GET', '/requests');
    expect(pub.headers['cache-control']).toBe('public, max-age=60');
    expect(pub.json().items[0]).toMatchObject({ id, voted: false });
  });
  it('reviewers set the status; closed requests take no votes', async () => {
    expect(
      (await call('PATCH', `/admin/requests/${id}`, reader, { status: 'planned' })).statusCode,
    ).toBe(403);
    expect(
      (await call('PATCH', `/admin/requests/${id}`, reviewer, { status: 'planned' })).json().status,
    ).toBe('planned');
    expect((await call('POST', `/requests/${id}/vote`, reader2)).statusCode).toBe(409);
  });
});

describe('licences and publishing', () => {
  let sourceId: number, bookId: number;
  beforeAll(async () => {
    const [s] = await db
      .insert(schema.sources)
      .values({
        ...FIXTURE_SOURCE,
        key: 'fixture-admin',
        permissionStatus: 'pending',
        license: null,
      })
      .returning({ id: schema.sources.id });
    sourceId = s!.id;
    const [b] = await db
      .insert(schema.books)
      .values({
        slug: 'fixture-admin-book',
        titleEn: '[FIXTURE] Admin book',
        category: 'hadith',
        kind: 'text',
        sourceId,
        status: 'draft',
      })
      .returning({ id: schema.books.id });
    bookId = b!.id;
  });
  it('cannot publish without a cleared source and a licence', async () => {
    const list = (await call('GET', '/admin/books', admin)).json().items;
    expect(list.find((b: { id: number }) => b.id === bookId)).toMatchObject({
      publishable: false,
      status: 'draft',
    });
    const r1 = await call('PATCH', `/admin/books/${bookId}`, admin, { status: 'published' });
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error.message).toContain('permission');
    await call('PATCH', `/admin/sources/${sourceId}`, admin, { permissionStatus: 'cleared' });
    const r2 = await call('PATCH', `/admin/books/${bookId}`, admin, { status: 'published' });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error.message).toContain('licence');
    const r3 = await call('PATCH', `/admin/sources/${sourceId}`, admin, {
      license: 'CC BY 4.0 [FIXTURE]',
    });
    expect(r3.json()).toMatchObject({
      permissionStatus: 'cleared',
      license: 'CC BY 4.0 [FIXTURE]',
      books: 1,
    });
    const r4 = await call('PATCH', `/admin/books/${bookId}`, admin, { status: 'published' });
    expect(r4.json()).toMatchObject({ status: 'published', publishable: true });
  });
  it('a source with published books cannot lose its clearance', async () => {
    const res = await call('PATCH', `/admin/sources/${sourceId}`, admin, {
      permissionStatus: 'denied',
    });
    expect(res.statusCode).toBe(409);
    const actions = (await call('GET', '/admin/audit?entityType=book', admin))
      .json()
      .items.map((a: { action: string }) => a.action);
    expect(actions).toEqual(['book.update']);
  });
});

describe('users, glossary, jobs and sync', () => {
  it('admins change roles but not their own; disabling ends sessions', async () => {
    expect(
      (await call('PATCH', `/admin/users/${admin.id}`, admin, { role: 'reader' })).statusCode,
    ).toBe(409);
    const r = await call('PATCH', `/admin/users/${reader2.id}`, admin, { role: 'contributor' });
    expect(r.json()).toMatchObject({ role: 'contributor', disabled: false });
    expect((await call('GET', '/me', reader2)).statusCode).toBe(200);
    await call('PATCH', `/admin/users/${reader2.id}`, admin, { disabled: true });
    expect((await call('GET', '/me', reader2)).statusCode).toBe(401);
    const found = (await call('GET', '/admin/users?q=READER2@', admin)).json().items;
    expect(found).toHaveLength(1);
  });

  it('glossary terms are added, edited and removed with an audit trail', async () => {
    const put = await call('PUT', '/admin/glossary', reviewer, {
      termAr: 'الفطرة',
      preferredUr: 'فطرت [FIXTURE]',
    });
    expect(put.json()).toMatchObject({ termAr: 'الفطرة', preferredUr: 'فطرت [FIXTURE]' });
    await call('PUT', '/admin/glossary', reviewer, {
      termAr: 'الفطرة',
      preferredUr: 'فطرت',
      preferredEn: 'innate nature',
    });
    expect((await call('DELETE', `/admin/glossary/${put.json().id}`, reviewer)).statusCode).toBe(
      200,
    );
    const acts = await q<{ action: string }>(
      sql`select action from audit_log where entity_type = 'glossary_term' order by id`,
    );
    expect(acts.map((a) => a.action)).toEqual([
      'glossary.create',
      'glossary.update',
      'glossary.delete',
    ]);
  });

  it('translation and sync runs go to the workers (503 without a queue)', async () => {
    const t = await call('POST', '/admin/translate', admin, {
      lang: 'ur',
      book: 'al-kafi',
      limit: 10,
    });
    expect(t.statusCode).toBe(202);
    expect(jobs.added).toContainEqual({
      queue: 'translate',
      name: 'run',
      data: { lang: 'ur', book: 'al-kafi', limit: 10, mode: 'direct', createdBy: admin.id },
    });
    expect((await call('POST', '/admin/translate', reviewer, { lang: 'ur' })).statusCode).toBe(403);
    expect((await call('POST', '/admin/sync', admin, {}, noJobs)).statusCode).toBe(503);
    expect((await call('POST', '/admin/sync', admin, { book: 'al-kafi' })).statusCode).toBe(202);
  });

  it('sync diffs are applied once on approval', async () => {
    const [src] = await q<{ id: number }>(sql`select id from sources where key = 'thaqalayn'`);
    const [t] = await q<{
      translator: string;
    }>(sql`select translator from translations where entity_type = 'hadith'
      and entity_id = ${hadithId} and lang = 'en' and origin = 'published'`);
    const diff = {
      op: 'update',
      field: 'translation_en',
      path: 'x',
      book: 'al-kafi',
      before: null,
      after: '[FIXTURE] synced',
      translator: t!.translator,
    };
    const [d] = await q<{
      id: number;
    }>(sql`insert into sync_diffs (source_id, entity_type, entity_id, diff)
      values (${src!.id}, 'hadith', ${hadithId}, ${JSON.stringify(diff)}::jsonb) returning id`);
    const list = (await call('GET', '/admin/sync-diffs', admin)).json();
    expect(list.total).toBe(1);
    expect(
      (
        await call('POST', `/admin/sync-diffs/${d!.id}/decision`, admin, { action: 'approve' })
      ).json(),
    ).toEqual({ status: 'approved' });
    const h = (await call('GET', `/hadith/${hadithId}?lang=en`)).json();
    expect(h.translations.find((x: { origin: string }) => x.origin === 'published').text).toBe(
      '[FIXTURE] synced',
    );
    expect(
      (await call('POST', `/admin/sync-diffs/${d!.id}/decision`, admin, { action: 'approve' }))
        .statusCode,
    ).toBe(409);
    expect(
      (await call('POST', '/admin/sync-diffs/999999/decision', admin, { action: 'approve' }))
        .statusCode,
    ).toBe(404);
  });
});
