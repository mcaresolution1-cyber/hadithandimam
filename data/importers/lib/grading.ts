import { normalizeArabic } from '@hl/shared';

export type GradeCode = 'sahih' | 'muwaththaq' | 'hasan' | 'daif' | 'majhul' | 'mursal';

export interface ParsedGrading {
  grader: string;
  gradeAr: string;
  gradeCode: GradeCode | null;
  work: string | null;
  reference: string | null;
}

const CODES: [string, GradeCode][] = [
  ['صحيح', 'sahih'],
  ['موثق', 'muwaththaq'],
  ['حسن', 'hasan'],
  ['ضعيف', 'daif'],
  ['مجهول', 'majhul'],
  ['مرسل', 'mursal'],
];

export const GRADE_LABEL_EN: Record<GradeCode, string> = {
  sahih: 'Sahih',
  muwaththaq: 'Muwaththaq',
  hasan: 'Hasan',
  daif: "Da'if",
  majhul: 'Majhul',
  mursal: 'Mursal',
};

/**
 * Maps an Arabic grade to a standard code only when it is unambiguous: the first word must be
 * one of the six grades. Compound or other verdicts ("كالصحيح", "معتبر", "لم يخرجه") keep their
 * Arabic text with a null code instead of being forced into a category.
 */
export function gradeCode(gradeAr: string): GradeCode | null {
  const first = normalizeArabic(gradeAr).split(' ')[0] ?? '';
  for (const [word, code] of CODES) if (first === normalizeArabic(word)) return code;
  return null;
}

/** Parses Thaqalayn's "Grader: grade - Work (ref)" strings. */
export function parseGrading(s: string): ParsedGrading | null {
  const m = /^\s*([^:]+?)\s*:\s*(.+?)\s*(?:-\s*(.+?))?\s*$/.exec(s);
  if (!m) return null;
  const [, grader, gradeAr, rest] = m;
  let work: string | null = rest ?? null;
  let reference: string | null = null;
  const ref = work ? /^(.*?)\s*\(([^()]*)\)\s*$/.exec(work) : null;
  if (ref) {
    work = ref[1]!.trim() || null;
    reference = ref[2]!.replace(/\s+/g, '').trim() || null;
  }
  return {
    grader: grader!.trim(),
    gradeAr: gradeAr!.trim(),
    gradeCode: gradeCode(gradeAr!),
    work,
    reference,
  };
}
