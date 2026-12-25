'use client';

/*
 * The device's own voice (Web Speech API), the last fallback when the server has no recording and
 * cannot synthesise one. It reads the text the page shows; nothing is sent anywhere.
 */

export type SpeechLang = 'ar' | 'ur' | 'en';

const BCP47: Record<SpeechLang, string> = { ar: 'ar', ur: 'ur', en: 'en' };

export function speechSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/** The device's voices; some browsers load them a moment after the page. */
export async function deviceVoices(waitMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return [];
  const now = speechSynthesis.getVoices();
  if (now.length) return now;
  return new Promise((resolve) => {
    const done = () => {
      speechSynthesis.removeEventListener('voiceschanged', done);
      resolve(speechSynthesis.getVoices());
    };
    speechSynthesis.addEventListener('voiceschanged', done);
    setTimeout(done, waitMs);
  });
}

/** A voice for the language (local voices first), or null when the device has none. */
export function voiceFor(voices: SpeechSynthesisVoice[], lang: SpeechLang) {
  const want = BCP47[lang];
  const matches = voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === want);
  return matches.find((v) => v.localService) ?? matches[0] ?? null;
}

/** Sentences of at most ~220 characters: long single utterances stop early in some browsers. */
export function speechChunks(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const sentence of text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?؟۔:؛])\s+/u)) {
    if (!sentence) continue;
    if (sentence.length <= max) {
      out.push(sentence);
      continue;
    }
    // Too long: break at commas, then at spaces.
    let rest = sentence;
    while (rest.length > max) {
      const cut =
        Math.max(rest.lastIndexOf('، ', max), rest.lastIndexOf(', ', max)) > max / 3
          ? Math.max(rest.lastIndexOf('، ', max), rest.lastIndexOf(', ', max)) + 1
          : rest.lastIndexOf(' ', max) > 0
            ? rest.lastIndexOf(' ', max)
            : max;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

export interface Speaking {
  pause(): void;
  resume(): void;
  stop(): void;
}

/** Reads the text aloud, chunk by chunk. Calls back as it starts, pauses and ends. */
export function speak(
  text: string,
  voice: SpeechSynthesisVoice,
  rate: number,
  on: { start(): void; end(): void; error(message: string): void; progress(done: number): void },
): Speaking {
  const chunks = speechChunks(text);
  let stopped = false;
  speechSynthesis.cancel();
  chunks.forEach((c, i) => {
    const u = new SpeechSynthesisUtterance(c);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = rate;
    if (i === 0) u.onstart = () => on.start();
    u.onend = () => {
      if (stopped) return;
      on.progress((i + 1) / chunks.length);
      if (i === chunks.length - 1) on.end();
    };
    u.onerror = (e) => {
      // "interrupted" and "canceled" come from our own stop or a new passage.
      if (stopped || e.error === 'interrupted' || e.error === 'canceled') return;
      stopped = true;
      on.error(e.error);
    };
    speechSynthesis.speak(u);
  });
  return {
    pause: () => speechSynthesis.pause(),
    resume: () => speechSynthesis.resume(),
    stop: () => {
      stopped = true;
      speechSynthesis.cancel();
    },
  };
}
