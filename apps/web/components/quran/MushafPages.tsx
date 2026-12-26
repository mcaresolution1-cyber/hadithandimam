import { pageOf } from '@/lib/mushaf-pages';

const arNum = new Intl.NumberFormat('ar-u-nu-arab');

/**
 * The surah as pages of the Madani mushaf: continuous Arabic text, each ayah closed by its
 * number, with the page number under each page. Ayahs keep their `ayah-N` anchors, so jumping
 * and the recitation highlight work as in the verse view.
 */
export function MushafPages({
  ayahs,
  surah,
  pageLabel,
  bismillah,
}: {
  ayahs: { id: number; no: number; text: string }[];
  surah: number;
  pageLabel: (n: number) => string;
  bismillah: boolean;
}) {
  // The imported text opens ayah 1 with the basmala; show it once, centred above the page.
  let opening: string | null = null;
  const list = ayahs.map((a) => {
    if (!bismillah || a.no !== 1) return a;
    const words = a.text.split(/\s+/);
    if (!/^بِسْمِ/.test(words[0] ?? '') || words.length < 5) return a;
    opening = words.slice(0, 4).join(' ');
    return { ...a, text: words.slice(4).join(' ') };
  });
  const pages: { page: number; ayahs: typeof ayahs }[] = [];
  for (const a of list) {
    const page = pageOf(surah, a.no);
    const last = pages[pages.length - 1];
    if (last && last.page === page) last.ayahs.push(a);
    else pages.push({ page, ayahs: [a] });
  }
  return (
    <div className="mushaf" data-testid="mushaf">
      {pages.map((p, i) => (
        <section key={p.page} className="mushaf__page" aria-label={pageLabel(p.page)}>
          {i === 0 && opening ? (
            <p className="mushaf__bismillah hl-quran" lang="ar" dir="rtl">
              {opening}
            </p>
          ) : null}
          <p className="mushaf__text hl-quran" lang="ar" dir="rtl">
            {p.ayahs.map((a) => (
              <span key={a.id} id={`ayah-${a.no}`} className="mushaf__ayah" data-ayah={a.no}>
                {a.text}{' '}
                <span className="mushaf__no" aria-label={String(a.no)}>
                  {arNum.format(a.no)}
                </span>{' '}
              </span>
            ))}
          </p>
          <p className="mushaf__pno hl-tabular">{pageLabel(p.page)}</p>
        </section>
      ))}
    </div>
  );
}
