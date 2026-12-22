import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schema, sql, type Db } from '@hl/db';

export const GLOSSARY_CSV = join(dirname(fileURLToPath(import.meta.url)), '../glossary/terms.csv');

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((f) => f.trim())) out.push(row);
    row = [];
    field = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) out.push(row);
  return out;
}

/**
 * Loads data/glossary/terms.csv into glossary_terms, matching on term_ar. Idempotent; terms added
 * in the admin are kept (nothing is deleted).
 */
export async function importGlossary(db: Db, path = GLOSSARY_CSV) {
  const [header, ...rows] = parseCsv((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
  const cols = header!.map((h) => h.trim());
  const need = ['term_ar', 'preferred_ur', 'preferred_en', 'notes'];
  if (need.some((n) => !cols.includes(n)))
    throw new Error(`${path}: expected columns ${need.join(', ')}; found ${cols.join(', ')}`);
  const get = (r: string[], n: string) => r[cols.indexOf(n)]?.trim() || null;
  const values = rows
    .map((r) => ({
      termAr: get(r, 'term_ar')!,
      preferredUr: get(r, 'preferred_ur'),
      preferredEn: get(r, 'preferred_en'),
      notes: get(r, 'notes'),
    }))
    .filter((v) => v.termAr);
  if (!values.length) return { terms: 0 };
  await db
    .insert(schema.glossaryTerms)
    .values(values)
    .onConflictDoUpdate({
      target: schema.glossaryTerms.termAr,
      set: {
        preferredUr: sql`excluded.preferred_ur`,
        preferredEn: sql`excluded.preferred_en`,
        notes: sql`excluded.notes`,
      },
    });
  return { terms: values.length };
}
