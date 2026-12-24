/**
 * Human Quran recitations from free public CDNs, played ayah by ayah in the reader's browser.
 * Every URL pattern below was checked to answer 200 (Dec 2026). EveryAyah is first; Islamic
 * Network (alquran.cloud's CDN) is the fallback when a file fails. No key, no server proxying.
 */
export interface Qari {
  id: string;
  name: string;
  style?: string;
  /** EveryAyah folder: https://everyayah.com/data/{folder}/{SSS}{AAA}.mp3 */
  everyAyah: string;
  /** Islamic Network: https://cdn.islamic.network/quran/audio/{bitrate}/{edition}/{global}.mp3 */
  network?: { edition: string; bitrate: number };
}

export const QARIS: Qari[] = [
  {
    id: 'alafasy',
    name: 'Mishary Rashid Alafasy',
    everyAyah: 'Alafasy_128kbps',
    network: { edition: 'ar.alafasy', bitrate: 128 },
  },
  {
    id: 'parhizgar',
    name: 'Shahriar Parhizgar',
    everyAyah: 'Parhizgar_48kbps',
    network: { edition: 'ar.parhizgar', bitrate: 48 },
  },
  {
    id: 'minshawi',
    name: 'Muhammad Siddiq al-Minshawi',
    style: 'Murattal',
    everyAyah: 'Minshawy_Murattal_128kbps',
    network: { edition: 'ar.minshawi', bitrate: 128 },
  },
  {
    id: 'minshawi-mujawwad',
    name: 'Muhammad Siddiq al-Minshawi',
    style: 'Mujawwad',
    everyAyah: 'Minshawy_Mujawwad_192kbps',
    network: { edition: 'ar.minshawimujawwad', bitrate: 64 },
  },
  {
    id: 'abdulbasit',
    name: 'Abdul Basit Abdus-Samad',
    style: 'Murattal',
    everyAyah: 'Abdul_Basit_Murattal_192kbps',
    network: { edition: 'ar.abdulbasitmurattal', bitrate: 192 },
  },
  {
    id: 'abdulbasit-mujawwad',
    name: 'Abdul Basit Abdus-Samad',
    style: 'Mujawwad',
    everyAyah: 'Abdul_Basit_Mujawwad_128kbps',
  },
  {
    id: 'husary',
    name: 'Mahmoud Khalil al-Husary',
    everyAyah: 'Husary_128kbps',
    network: { edition: 'ar.husary', bitrate: 128 },
  },
];
export const DEFAULT_QARI = 'alafasy';

/** Ayahs per surah (Hafs, 6,236 in all), for the global ayah number the fallback CDN uses. */
export const AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112,
  78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37,
  35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52,
  44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8,
  8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export function globalAyah(surah: number, ayah: number) {
  let n = ayah;
  for (let i = 0; i < surah - 1; i++) n += AYAH_COUNTS[i]!;
  return n;
}

export const qariById = (id: string | null | undefined) =>
  QARIS.find((q) => q.id === id) ?? QARIS.find((q) => q.id === DEFAULT_QARI)!;

const pad = (n: number) => String(n).padStart(3, '0');

/** The recitation URLs for one ayah, best first. */
export function recitationUrls(q: Qari, surah: number, ayah: number): string[] {
  const out = [`https://everyayah.com/data/${q.everyAyah}/${pad(surah)}${pad(ayah)}.mp3`];
  if (q.network)
    out.push(
      `https://cdn.islamic.network/quran/audio/${q.network.bitrate}/${q.network.edition}/${globalAyah(surah, ayah)}.mp3`,
    );
  return out;
}
