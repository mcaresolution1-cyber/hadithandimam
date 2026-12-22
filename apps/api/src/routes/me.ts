import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { LOCALES } from '@hl/shared';
import { sql, type Db } from '@hl/db';
import { clearSessionCookie, requireUser } from '../auth/plugin.js';
import * as auth from '../auth/service.js';
import type { Env } from '../env.js';
import { ApiError } from '../lib/errors.js';
import { ErrorBody } from '../schemas/common.js';
import * as P from '../services/personal.js';
import { PublicUser } from './auth.js';

const Entity = z
  .object({ type: z.enum(P.PERSONAL_TYPES), id: z.coerce.number().int().positive() })
  .meta({ id: 'EntityRef' });
const Target = z
  .object({
    book: z.string().optional(),
    volume: z.number().int().optional(),
    section: z.number().int().optional(),
    chapter: z.number().int().optional(),
    page: z.number().int().optional(),
    hadith: z.number().int().optional(),
    surah: z.number().int().optional(),
    ayah: z.number().int().optional(),
    dua: z.string().optional(),
    pdf: z.number().int().optional(),
  })
  .meta({
    id: 'Target',
    description: 'Where the entity sits; clients build their own links from it',
  });
const Described = { label: z.string(), target: Target };
const Bookmark = z
  .object({
    id: z.string().uuid(),
    entity: Entity,
    collectionId: z.string().uuid().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deleted: z.boolean(),
    ...Described,
  })
  .meta({ id: 'Bookmark' });
const Color = z.enum(['gold', 'green', 'blue', 'rose']);
const Highlight = z
  .object({
    id: z.string().uuid(),
    entity: Entity,
    lang: z.string(),
    start: z.number().int(),
    end: z.number().int(),
    color: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deleted: z.boolean(),
  })
  .meta({ id: 'Highlight' });
const Note = z
  .object({
    id: z.string().uuid(),
    entity: Entity,
    bodyMd: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deleted: z.boolean(),
    ...Described,
  })
  .meta({ id: 'Note' });
const Collection = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    isPublic: z.boolean(),
    count: z.number().int(),
    updatedAt: z.string(),
  })
  .meta({ id: 'Collection' });
const Progress = z
  .object({
    book: z.object({ slug: z.string(), title: z.string() }),
    entity: Entity,
    percent: z.number(),
    updatedAt: z.string(),
    ...Described,
  })
  .meta({ id: 'Progress' });
const HistoryItem = z
  .object({ id: z.string().uuid(), entity: Entity, visitedAt: z.string(), ...Described })
  .meta({ id: 'HistoryItem' });
const SettingsBody = z.object({
  theme: z.enum(['auto', 'light', 'sepia', 'dark']),
  fontAr: z.enum(['amiri', 'naskh', 'plex']),
  sizeAr: z.number().int().min(14).max(64),
  fontUr: z.enum(['nastaliq', 'naskh']),
  sizeUr: z.number().int().min(12).max(56),
  sizeEn: z.number().int().min(12).max(40),
  lineSpacing: z.number().min(1).max(3.5),
  layout: z.enum(['stacked', 'parallel', 'interlinear', 'single']),
  numerals: z.enum(['arabic', 'latin']),
  uiLocale: z.enum(LOCALES),
  translationsShown: z.array(z.enum(['ar', 'ur', 'en'])).max(3),
  narratorPref: z.string().max(40).nullable(),
});
const Settings = SettingsBody.extend({
  theme: z.string(),
  fontAr: z.string(),
  fontUr: z.string(),
  layout: z.string(),
  numerals: z.string(),
  uiLocale: z.string(),
  translationsShown: z.array(z.string()),
  updatedAt: z.string(),
}).meta({ id: 'Settings' });
const Notification = z
  .object({
    id: z.string().uuid(),
    type: z.string(),
    payload: z.record(z.string(), z.unknown()),
    readAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .meta({ id: 'Notification' });
const Created = z.object({ id: z.string().uuid().nullable() }).meta({ id: 'Created' });
const Ok = z.object({ ok: z.literal(true) });
const IdP = z.object({ id: z.string().uuid() });
const LocaleQ = z.object({ locale: z.enum(LOCALES).default('en') });
const Stamp = z.coerce.date();

const SyncBody = z
  .object({
    since: Stamp.optional().describe(
      'Server time from the previous sync; omit for a full snapshot',
    ),
    bookmarks: z
      .array(
        z.object({
          entity: Entity,
          collectionId: z.string().uuid().nullable().optional(),
          updatedAt: Stamp,
          deleted: z.boolean().default(false),
        }),
      )
      .max(2000)
      .default([]),
    highlights: z
      .array(
        z.object({
          id: z.string().uuid(),
          entity: Entity,
          lang: z.string().max(5),
          start: z.number().int().min(0),
          end: z.number().int().min(1),
          color: Color,
          updatedAt: Stamp,
          deleted: z.boolean().default(false),
        }),
      )
      .max(2000)
      .default([]),
    notes: z
      .array(
        z.object({
          id: z.string().uuid(),
          entity: Entity,
          bodyMd: z.string().max(20000),
          updatedAt: Stamp,
          deleted: z.boolean().default(false),
        }),
      )
      .max(1000)
      .default([]),
    progress: z
      .array(z.object({ entity: Entity, percent: z.number().min(0).max(100), updatedAt: Stamp }))
      .max(500)
      .default([]),
    history: z
      .array(z.object({ entity: Entity, visitedAt: Stamp }))
      .max(500)
      .default([]),
    locale: z.enum(LOCALES).default('en'),
  })
  .meta({ id: 'SyncRequest' });
const SyncResult = z
  .object({
    serverTime: z.string(),
    bookmarks: z.array(Bookmark),
    highlights: z.array(Highlight),
    notes: z.array(Note),
    progress: z.array(Progress),
    rejected: z.array(z.object({ kind: z.string(), index: z.number().int(), reason: z.string() })),
  })
  .meta({ id: 'SyncResult' });

const errors = { 400: ErrorBody, 401: ErrorBody, 403: ErrorBody, 404: ErrorBody };
const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];

export const meRoutes: FastifyPluginAsync<{ db: Db; env: Env }> = async (app, { db, env }) => {
  const r = app.withTypeProvider<ZodTypeProvider>();
  // Personal data is private: never cached by browsers or CDNs.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  const s = (operationId: string, summary: string) => ({
    tags: ['me'],
    operationId,
    summary,
    security,
  });

  r.get(
    '/me',
    { schema: { ...s('getMe', 'The signed-in user'), response: { 200: PublicUser, ...errors } } },
    async (req) => {
      const u = await auth.userById(db, requireUser(req).id);
      return auth.publicUser(u!);
    },
  );

  r.get(
    '/session',
    {
      schema: {
        ...s(
          'getSession',
          'Who is signed in, or null for a guest (always 200, so a guest page load logs no error)',
        ),
        response: { 200: z.object({ user: PublicUser.nullable() }) },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      if (!req.user) return { user: null };
      const u = await auth.userById(db, req.user.id);
      return { user: u ? auth.publicUser(u) : null };
    },
  );

  r.patch(
    '/me',
    {
      schema: {
        ...s('updateMe', 'Update name, locale or picture URL'),
        body: z.object({
          name: z.string().trim().max(100).nullable().optional(),
          locale: z.enum(LOCALES).optional(),
          image: z.string().url().max(500).nullable().optional(),
        }),
        response: { 200: PublicUser, ...errors },
      },
    },
    async (req) => {
      const u = requireUser(req);
      const b = req.body;
      await db.execute(
        sql`update users set name = ${b.name === undefined ? sql`name` : b.name}, locale = coalesce(${b.locale ?? null}, locale),
            image = ${b.image === undefined ? sql`image` : b.image}, updated_at = now() where id = ${u.id}`,
      );
      return auth.publicUser((await auth.userById(db, u.id))!);
    },
  );

  r.post(
    '/me/password',
    {
      config: { rateLimit: { max: env.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } },
      schema: {
        ...s(
          'changePassword',
          'Change (or, for Google-only accounts, set) the password. Signs out other devices',
        ),
        body: z.object({
          current: z.string().max(200).optional(),
          password: z.string().min(8).max(200),
        }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const me = requireUser(req);
      const u = (await auth.userById(db, me.id))!;
      if (
        u.password_hash &&
        !(req.body.current && (await auth.verifyPassword(u.password_hash, req.body.current)))
      )
        throw new ApiError(403, 'forbidden', 'Current password is incorrect');
      await db.execute(
        sql`update users set password_hash = ${await auth.hashPassword(req.body.password)}, updated_at = now() where id = ${u.id}`,
      );
      await auth.revokeAllSessions(db, u.id, me.sessionId);
      return { ok: true as const };
    },
  );

  r.get(
    '/me/sessions',
    {
      schema: {
        ...s('listSessions', 'Devices signed in to this account'),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                id: z.string(),
                client: z.string(),
                current: z.boolean(),
                createdAt: z.string(),
                lastUsedAt: z.string().nullable(),
                userAgent: z.string().nullable(),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      const me = requireUser(req);
      const items = await auth.listUserSessions(db, me.id);
      return {
        items: items.map((x) => ({
          id: x.id,
          client: x.client,
          current: x.id === me.sessionId,
          createdAt: new Date(x.created_at).toISOString(),
          lastUsedAt: x.last_used_at ? new Date(x.last_used_at).toISOString() : null,
          userAgent: x.user_agent,
        })),
      };
    },
  );

  r.delete(
    '/me',
    {
      schema: {
        ...s(
          'deleteMe',
          'Delete the account and all personal data. Needs the password when one is set',
        ),
        body: z.object({ password: z.string().max(200).optional(), confirm: z.literal('DELETE') }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req, reply) => {
      const me = requireUser(req);
      const u = (await auth.userById(db, me.id))!;
      if (
        u.password_hash &&
        !(req.body.password && (await auth.verifyPassword(u.password_hash, req.body.password)))
      )
        throw new ApiError(403, 'forbidden', 'Password is incorrect');
      await db.execute(sql`delete from users where id = ${u.id}`);
      clearSessionCookie(reply, env);
      return { ok: true as const };
    },
  );

  // ---- bookmarks
  r.get(
    '/me/bookmarks',
    {
      schema: {
        ...s('listBookmarks', 'Bookmarks, newest first'),
        querystring: LocaleQ.extend({ collection: z.string().uuid().optional() }),
        response: { 200: z.object({ items: z.array(Bookmark) }), ...errors },
      },
    },
    async (req) => {
      const items = await P.listBookmarks(db, requireUser(req).id, req.query.locale);
      return {
        items: req.query.collection
          ? items.filter((b) => b.collectionId === req.query.collection)
          : items,
      };
    },
  );
  r.post(
    '/me/bookmarks',
    {
      schema: {
        ...s('addBookmark', 'Bookmark something (idempotent; also moves it to a collection)'),
        body: z.object({ entity: Entity, collectionId: z.string().uuid().nullable().optional() }),
        response: { 201: Created, ...errors },
      },
    },
    async (req, reply) => {
      reply.code(201);
      return { id: await P.putBookmark(db, requireUser(req).id, req.body) };
    },
  );
  r.delete(
    '/me/bookmarks/:id',
    {
      schema: {
        ...s('deleteBookmark', 'Remove a bookmark'),
        params: IdP,
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.deleteById(db, 'bookmarks', requireUser(req).id, req.params.id);
      return { ok: true as const };
    },
  );

  // ---- highlights
  r.get(
    '/me/highlights',
    {
      schema: {
        ...s('listHighlights', 'Highlights, optionally for one entity'),
        querystring: z.object({
          type: z.enum(P.PERSONAL_TYPES).optional(),
          id: z.coerce.number().int().optional(),
        }),
        response: { 200: z.object({ items: z.array(Highlight) }), ...errors },
      },
    },
    async (req) => {
      const q = req.query;
      return {
        items: await P.listHighlights(db, requireUser(req).id, {
          entity: q.type && q.id ? { type: q.type, id: q.id } : undefined,
        }),
      };
    },
  );
  r.post(
    '/me/highlights',
    {
      schema: {
        ...s('addHighlight', 'Highlight a range of one text (character offsets in that language)'),
        body: z.object({
          id: z.string().uuid().optional(),
          entity: Entity,
          lang: z.enum(['ar', 'ur', 'en']),
          start: z.number().int().min(0),
          end: z.number().int().min(1),
          color: Color,
        }),
        response: { 201: Created, ...errors },
      },
    },
    async (req, reply) => {
      reply.code(201);
      return { id: await P.putHighlight(db, requireUser(req).id, req.body) };
    },
  );
  r.delete(
    '/me/highlights/:id',
    {
      schema: {
        ...s('deleteHighlight', 'Remove a highlight'),
        params: IdP,
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.deleteById(db, 'highlights', requireUser(req).id, req.params.id);
      return { ok: true as const };
    },
  );

  // ---- notes
  r.get(
    '/me/notes',
    {
      schema: {
        ...s('listNotes', 'Notes, recently edited first'),
        querystring: LocaleQ.extend({
          type: z.enum(P.PERSONAL_TYPES).optional(),
          id: z.coerce.number().int().optional(),
        }),
        response: { 200: z.object({ items: z.array(Note) }), ...errors },
      },
    },
    async (req) => {
      const q = req.query;
      return {
        items: await P.listNotes(db, requireUser(req).id, q.locale, {
          entity: q.type && q.id ? { type: q.type, id: q.id } : undefined,
        }),
      };
    },
  );
  r.post(
    '/me/notes',
    {
      schema: {
        ...s('saveNote', 'Create a note, or update one by id'),
        body: z.object({
          id: z.string().uuid().optional(),
          entity: Entity,
          bodyMd: z.string().trim().min(1).max(20000),
        }),
        response: { 201: Created, ...errors },
      },
    },
    async (req, reply) => {
      reply.code(201);
      return { id: await P.putNote(db, requireUser(req).id, req.body) };
    },
  );
  r.delete(
    '/me/notes/:id',
    {
      schema: {
        ...s('deleteNote', 'Delete a note'),
        params: IdP,
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.deleteById(db, 'notes', requireUser(req).id, req.params.id);
      return { ok: true as const };
    },
  );

  // ---- collections
  r.get(
    '/me/collections',
    {
      schema: {
        ...s('listCollections', 'Bookmark collections'),
        response: { 200: z.object({ items: z.array(Collection) }), ...errors },
      },
    },
    async (req) => ({
      items: await P.listCollections(db, requireUser(req).id),
    }),
  );
  r.post(
    '/me/collections',
    {
      schema: {
        ...s('createCollection', 'Create a collection'),
        body: z.object({
          name: z.string().trim().min(1).max(80),
          isPublic: z.boolean().default(false),
        }),
        response: { 201: Created, ...errors },
      },
    },
    async (req, reply) => {
      reply.code(201);
      return { id: await P.createCollection(db, requireUser(req).id, req.body) };
    },
  );
  r.patch(
    '/me/collections/:id',
    {
      schema: {
        ...s('updateCollection', 'Rename or share a collection'),
        params: IdP,
        body: z.object({
          name: z.string().trim().min(1).max(80).optional(),
          isPublic: z.boolean().optional(),
        }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.updateCollection(db, requireUser(req).id, req.params.id, req.body);
      return { ok: true as const };
    },
  );
  r.delete(
    '/me/collections/:id',
    {
      schema: {
        ...s('deleteCollection', 'Delete a collection (its bookmarks stay)'),
        params: IdP,
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const u = requireUser(req);
      await P.deleteById(db, 'collections', u.id, req.params.id);
      await db.execute(
        sql`update bookmarks set collection_id = null, updated_at = now() where collection_id = ${req.params.id} and user_id = ${u.id}`,
      );
      return { ok: true as const };
    },
  );

  // ---- progress and history
  r.get(
    '/me/progress',
    {
      schema: {
        ...s('listProgress', 'Where the reader is in each book, most recent first'),
        querystring: LocaleQ,
        response: { 200: z.object({ items: z.array(Progress) }), ...errors },
      },
    },
    async (req) => ({ items: await P.listProgress(db, requireUser(req).id, req.query.locale) }),
  );
  r.put(
    '/me/progress',
    {
      schema: {
        ...s('saveProgress', 'Record the place in a book'),
        body: z.object({ entity: Entity, percent: z.number().min(0).max(100) }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.putProgress(db, requireUser(req).id, req.body);
      return { ok: true as const };
    },
  );
  r.get(
    '/me/history',
    {
      schema: {
        ...s('listHistory', 'Reading history, newest first'),
        querystring: LocaleQ.extend({
          limit: z.coerce.number().int().min(1).max(200).default(50),
          before: Stamp.optional(),
        }),
        response: { 200: z.object({ items: z.array(HistoryItem) }), ...errors },
      },
    },
    async (req) => ({
      items: await P.listHistory(
        db,
        requireUser(req).id,
        req.query.locale,
        req.query.limit,
        req.query.before,
      ),
    }),
  );
  r.post(
    '/me/history',
    {
      schema: {
        ...s('addHistory', 'Record a visit'),
        body: z.object({ entity: Entity }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.addHistory(db, requireUser(req).id, req.body);
      return { ok: true as const };
    },
  );
  r.delete(
    '/me/history',
    { schema: { ...s('clearHistory', 'Clear reading history'), response: { 200: Ok, ...errors } } },
    async (req) => {
      await db.execute(sql`delete from reading_history where user_id = ${requireUser(req).id}`);
      return { ok: true as const };
    },
  );

  // ---- settings and notifications
  r.get(
    '/me/settings',
    {
      schema: {
        ...s('getSettings', 'Reading and display settings'),
        response: { 200: Settings, ...errors },
      },
    },
    async (req) => P.getSettings(db, requireUser(req).id),
  );
  r.put(
    '/me/settings',
    {
      schema: {
        ...s('saveSettings', 'Change settings (partial)'),
        body: SettingsBody.partial(),
        response: { 200: Settings, ...errors },
      },
    },
    async (req) => P.putSettings(db, requireUser(req).id, req.body),
  );
  r.get(
    '/me/notifications',
    {
      schema: {
        ...s('listNotifications', 'Latest notifications'),
        response: { 200: z.object({ items: z.array(Notification) }), ...errors },
      },
    },
    async (req) => ({
      items: await P.listNotifications(db, requireUser(req).id),
    }),
  );
  r.post(
    '/me/notifications/read',
    {
      schema: {
        ...s('readNotifications', 'Mark notifications read (all when no ids)'),
        body: z.object({ ids: z.array(z.string().uuid()).max(100).optional() }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      await P.markNotificationsRead(db, requireUser(req).id, req.body.ids);
      return { ok: true as const };
    },
  );

  // ---- sync: offline changes and guest data merge in, newest updatedAt wins
  r.post(
    '/me/sync',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        ...s(
          'sync',
          'Merge offline changes (last write wins by updatedAt) and get everything changed since `since`',
        ),
        description:
          'Used for guest-to-account merge on sign-in and for the offline outbox. Items that fail (e.g. content that no longer exists) are listed in `rejected`; the rest are applied. Deletions travel as `deleted: true` and come back as tombstones.',
        body: SyncBody,
        response: { 200: SyncResult, ...errors },
      },
    },
    async (req) => {
      const uid = requireUser(req).id;
      const b = req.body;
      const serverTime = new Date();
      const rejected: { kind: string; index: number; reason: string }[] = [];
      const each = async <T>(kind: string, items: T[], fn: (x: T) => Promise<unknown>) => {
        for (const [i, x] of items.entries()) {
          try {
            await fn(x);
          } catch (e) {
            rejected.push({ kind, index: i, reason: (e as Error).message });
          }
        }
      };
      // Client clocks drift: a change is never dated later than now.
      const clamp = (d: Date) => (d > serverTime ? serverTime : d);
      await each('bookmarks', b.bookmarks, (x) =>
        P.putBookmark(db, uid, { ...x, updatedAt: clamp(x.updatedAt) }),
      );
      await each('highlights', b.highlights, (x) =>
        P.putHighlight(db, uid, { ...x, updatedAt: clamp(x.updatedAt) }),
      );
      await each('notes', b.notes, (x) =>
        P.putNote(db, uid, { ...x, updatedAt: clamp(x.updatedAt) }),
      );
      await each('progress', b.progress, (x) =>
        P.putProgress(db, uid, { ...x, updatedAt: clamp(x.updatedAt) }),
      );
      await each('history', b.history, (x) =>
        P.addHistory(db, uid, { ...x, visitedAt: clamp(x.visitedAt) }),
      );
      // Overlap the window slightly so rows written in the same millisecond are not missed.
      const since = b.since ? new Date(b.since.getTime() - 1000) : undefined;
      return {
        serverTime: serverTime.toISOString(),
        bookmarks: await P.listBookmarks(db, uid, b.locale, since),
        highlights: await P.listHighlights(db, uid, { since }),
        notes: await P.listNotes(db, uid, b.locale, { since }),
        progress: await P.listProgress(db, uid, b.locale, 200),
        rejected,
      };
    },
  );
};
