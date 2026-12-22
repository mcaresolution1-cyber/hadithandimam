import { sql } from 'drizzle-orm';
import { normalizeArabic } from '@hl/shared';
import type { Db } from '../client.js';
import {
  books,
  chapters,
  hadith,
  sections,
  sources,
  users,
  volumes,
  translations,
} from '../schema/index.js';
import { FIXTURE_SOURCE, SOURCE_REGISTER, type SourceSeed } from './sources.js';

export { SOURCE_REGISTER, FIXTURE_SOURCE };

async function upsertSource(db: Db, s: SourceSeed): Promise<number> {
  const [row] = await db
    .insert(sources)
    .values(s)
    .onConflictDoUpdate({
      target: sources.key,
      set: {
        name: s.name,
        url: s.url,
        license: s.license,
        attributionText: s.attributionText,
        termsUrl: s.termsUrl,
        commercialOk: s.commercialOk,
        permissionStatus: s.permissionStatus,
        notes: s.notes,
      },
    })
    .returning({ id: sources.id });
  return row!.id;
}

export interface SeedOptions {
  /** Promote (or create) this user as admin. From ADMIN_EMAIL. */
  adminEmail?: string;
}

/** Base seed for every environment: licence register and the bootstrap admin. Idempotent. */
export async function seedBase(db: Db, opts: SeedOptions = {}) {
  for (const s of SOURCE_REGISTER) await upsertSource(db, s);

  let admin: string | null = null;
  if (opts.adminEmail) {
    const email = opts.adminEmail.trim().toLowerCase();
    // The password is set through the reset flow (milestone 6); no default password exists.
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`);
    const [row] = existing
      ? await db
          .update(users)
          .set({ role: 'admin' })
          .where(sql`${users.id} = ${existing.id}`)
          .returning({ id: users.id })
      : await db
          .insert(users)
          .values({ email, role: 'admin', name: 'Admin' })
          .returning({ id: users.id });
    admin = row!.id;
  }
  return { sources: SOURCE_REGISTER.length, admin };
}

/**
 * Development seed: a tiny, clearly labelled FIXTURE book so the reader can be exercised
 * before importers run. The text is placeholder, not a real hadith.
 */
export async function seedDev(db: Db) {
  const sourceId = await upsertSource(db, FIXTURE_SOURCE);

  const [book] = await db
    .insert(books)
    .values({
      slug: 'fixture-book',
      titleAr: '[FIXTURE] كتاب تجريبي',
      titleEn: '[FIXTURE] Sample book',
      titleUr: '[FIXTURE] نمونہ کتاب',
      category: 'hadith',
      kind: 'structured',
      sourceId,
      license: FIXTURE_SOURCE.license,
      status: 'published',
      descriptionMd: 'Development fixture. Placeholder text, not real content.',
    })
    .onConflictDoUpdate({ target: books.slug, set: { sourceId, status: 'published' } })
    .returning({ id: books.id });

  const [vol] = await db
    .insert(volumes)
    .values({ bookId: book!.id, number: 1, titleEn: '[FIXTURE] Volume 1' })
    .onConflictDoUpdate({
      target: [volumes.bookId, volumes.number],
      set: { titleEn: '[FIXTURE] Volume 1' },
    })
    .returning({ id: volumes.id });

  const [sec] = await db
    .insert(sections)
    .values({
      volumeId: vol!.id,
      number: 1,
      titleEn: '[FIXTURE] Section 1',
      titleAr: '[FIXTURE] كتاب ١',
    })
    .onConflictDoUpdate({
      target: [sections.volumeId, sections.number],
      set: { titleEn: '[FIXTURE] Section 1' },
    })
    .returning({ id: sections.id });

  let hadithCount = 0;
  for (const chNo of [1, 2]) {
    const [ch] = await db
      .insert(chapters)
      .values({
        sectionId: sec!.id,
        number: chNo,
        titleEn: `[FIXTURE] Chapter ${chNo}`,
        titleAr: `[FIXTURE] باب ${chNo}`,
      })
      .onConflictDoUpdate({
        target: [chapters.sectionId, chapters.number],
        set: { titleEn: `[FIXTURE] Chapter ${chNo}` },
      })
      .returning({ id: chapters.id });

    for (const hNo of [1, 2, 3]) {
      const isnadAr = 'عَنْ رَاوٍ تَجْرِيبِيٍّ';
      const matnAr = `هٰذَا نَصٌّ تَجْرِيبِيٌّ لِلِاخْتِبَارِ رَقْمُ ${chNo}-${hNo}`;
      const full = `${isnadAr}، ${matnAr}`;
      const [h] = await db
        .insert(hadith)
        .values({
          chapterId: ch!.id,
          number: hNo,
          numberInBook: (chNo - 1) * 3 + hNo,
          isnadAr,
          matnAr,
          textArFull: full,
          textArNorm: normalizeArabic(full),
          externalIds: { fixture: `${chNo}-${hNo}` },
        })
        .onConflictDoUpdate({
          target: [hadith.chapterId, hadith.number],
          set: { textArFull: full, textArNorm: normalizeArabic(full), isnadAr, matnAr },
        })
        .returning({ id: hadith.id });
      hadithCount++;

      await db
        .insert(translations)
        .values({
          entityType: 'hadith',
          entityId: h!.id,
          lang: 'en',
          text: `[FIXTURE] Placeholder English text ${chNo}-${hNo}. Not a real translation.`,
          translator: 'Fixture',
          origin: 'published',
          reviewStatus: 'approved',
          sourceId,
        })
        .onConflictDoNothing();
    }
  }
  return { book: 'fixture-book', hadith: hadithCount };
}
