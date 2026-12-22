/**
 * Splitting a passage into spoken segments. Text-to-speech reads one segment at a time and the
 * player highlights the segment being read, so the offsets point into the passage exactly as
 * the reader shows it.
 */
export interface SpeechSegment {
  /** Offsets into the passage (UTF-16, end exclusive). */
  from: number;
  to: number;
  text: string;
}

// Full stops in Arabic, Urdu and Latin script; then clause marks for long sentences.
const STOP = /[.!?؟۔]+["'»”)\]]*\s+|[\n\r]+/g;
const CLAUSE = /[،,؛;:]\s+/g;

function pieces(text: string, re: RegExp, base: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let start = 0;
  for (const m of text.matchAll(re)) {
    const end = m.index! + m[0].length;
    out.push({ from: base + start, to: base + end });
    start = end;
  }
  if (start < text.length) out.push({ from: base + start, to: base + text.length });
  return out;
}

/**
 * Sentences, with long ones split at clause marks and then at spaces so no segment is much
 * longer than `max` characters (TTS engines are slow and less natural on very long input).
 */
export function speechSegments(passage: string, max = 220): SpeechSegment[] {
  const out: SpeechSegment[] = [];
  const push = (from: number, to: number) => {
    const raw = passage.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (/[\p{L}\p{N}]/u.test(text))
      out.push({ from: from + lead, to: from + lead + text.length, text });
  };
  for (const s of pieces(passage, STOP, 0)) {
    if (s.to - s.from <= max) {
      push(s.from, s.to);
      continue;
    }
    for (const c of pieces(passage.slice(s.from, s.to), CLAUSE, s.from)) {
      let from = c.from;
      while (c.to - from > max) {
        const window = passage.slice(from, from + max);
        const cut = window.lastIndexOf(' ');
        const end = cut > max / 3 ? from + cut + 1 : from + max;
        push(from, end);
        from = end;
      }
      push(from, c.to);
    }
  }
  return out;
}
