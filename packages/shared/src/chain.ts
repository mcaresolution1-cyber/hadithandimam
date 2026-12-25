/*
 * Names in chains of transmission, as the books write them. Folding is only for spelling (vowel
 * marks, honorifics in brackets, hamza forms, alif maqsura, taʾ marbuta); it never merges
 * different names into one person.
 */

/** The folded key of a chain name: "أَبِي عَبْدِ اللهِ (عَلَيْهِ السَّلام)" → "ابي عبد الله". */
export function chainNameKey(name: string): string {
  // Step for step the SQL in apps/api/src/services/narrators.ts, so both give the same key.
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Chain words that are not names: pronouns, "his father", "some of our companions". */
const NOT_A_NAME =
  /^(عنه|عنهما|عنهم|عنها|ابيه|ابيهما|جده|مثله|غيره|رجل|رجل من اصحابنا|عده من اصحابنا|بعض اصحابنا|جماعه من اصحابنا|بعض اصحابه|غير واحد|غير واحد من اصحابنا|عده من اصحابه)$/;
/** Leftovers of a heuristic chain split that run into the text ("زرارة قال سألت أبا جعفر"). */
const SPEECH =
  /(^| )(قال|قالا|قلت|سالت|سمعت|يقول|حدثني|اخبرني|حدثنا|اخبرنا|رفعه|يرفعه|ان|انه)( |$)/;

/** Whether a folded key reads as a name (and so belongs in the narrators directory). */
export function isChainName(key: string): boolean {
  return key.length > 1 && key.split(' ').length <= 8 && !NOT_A_NAME.test(key) && !SPEECH.test(key);
}
