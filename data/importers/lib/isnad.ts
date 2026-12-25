import { normalizeArabic } from '@hl/shared';

export interface IsnadSplit {
  isnad: string | null;
  matn: string;
  /** Raw narrator names in chain order (unresolved). */
  narrators: string[];
}

const HONORIFIC_START = /^\((عليه|عليها|عليهما|عليهم|صلي|صلوات)/;

/**
 * Heuristic isnad/matn split for Arabic hadith text (sources do not mark it).
 * The chain ends at the first honorific after at least one "عن" ("from"), e.g.
 * "... عن أبي عبد الله (عليه السلام) | قال ...". When no such point exists the whole
 * text is the matn and isnad is null, so nothing is ever guessed silently.
 */
export function splitIsnad(text: string): IsnadSplit {
  const tokens = text.trim().split(/\s+/);
  let sawAn = false;
  let end = -1;
  for (let i = 0; i < tokens.length && i < 120; i++) {
    const n = normalizeArabic(tokens[i]!);
    if (n === 'عن' || n === 'وعن') sawAn = true;
    if (sawAn && HONORIFIC_START.test(n)) {
      // honorific may span tokens: "(عَلَيْهِ" "السَّلام)"
      let j = i;
      while (j < tokens.length && !tokens[j]!.includes(')')) j++;
      end = j;
      break;
    }
  }
  if (end < 0 || end >= tokens.length - 1) return { isnad: null, matn: text.trim(), narrators: [] };
  const isnad = tokens.slice(0, end + 1).join(' ');
  const matn = tokens.slice(end + 1).join(' ');
  const narrators = isnad
    .split(/\s+(?=\S)/)
    .reduce<string[][]>(
      (acc, tok) => {
        const n = normalizeArabic(tok);
        if (n === 'عن' || n === 'وعن') acc.push([]);
        else acc[acc.length - 1]!.push(tok);
        return acc;
      },
      [[]],
    )
    .map((t) =>
      t
        .join(' ')
        .replace(/[،,:]+$/, '')
        .trim(),
    )
    .filter(Boolean);
  return { isnad, matn, narrators };
}
