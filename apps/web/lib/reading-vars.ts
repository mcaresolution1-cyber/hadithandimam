/** Client-safe: no server imports here (Prefs.tsx runs in the browser). */
export function readingVars(p: {
  scale: number;
  scaleAr: number;
  scaleUr: number;
  scaleEn: number;
  leading: number;
}): Record<string, string> {
  return {
    '--hl-reading-scale': String(p.scale),
    '--hl-scale-ar': String(p.scaleAr),
    '--hl-scale-ur': String(p.scaleUr),
    '--hl-scale-en': String(p.scaleEn),
    '--hl-leading': String(p.leading),
  };
}
