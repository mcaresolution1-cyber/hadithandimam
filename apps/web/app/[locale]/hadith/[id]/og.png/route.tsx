import { ImageResponse } from 'next/og';
import { appName, isLocale } from '@hl/shared';

/*
 * Open Graph image: English translation and citation. Arabic is left to the in-app share image
 * (canvas), because the OG renderer does not shape Arabic script.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ locale: string; id: string }> },
) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !/^\d+$/.test(id)) return new Response('Not found', { status: 404 });
  const res = await fetch(`${API_URL}/v1/hadith/${id}?langs=en&locale=en`, {
    next: { revalidate: 86400 },
  });
  if (!res.ok) return new Response('Not found', { status: 404 });
  const h = (await res.json()) as { citation: { text: string }; translations: { text: string }[] };
  const text = h.translations[0]?.text ?? '';
  const short = text.length > 320 ? `${text.slice(0, 317)}…` : text;
  return new ImageResponse(
    <div
      style={{ width: '100%', height: '100%', display: 'flex', background: '#F7F1E3', padding: 48 }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          border: '2px solid #B08A3E',
          padding: 56,
          color: '#1F1A14',
        }}
      >
        <div
          style={{ fontSize: short.length > 200 ? 34 : 42, lineHeight: 1.45, fontFamily: 'serif' }}
        >
          {short}
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 24,
            color: '#5B5246',
          }}
        >
          <span>{h.citation.text}</span>
          <span style={{ color: '#1F3F8F' }}>{appName()}</span>
        </div>
      </div>
    </div>,
    { width: 1200, height: 630, headers: { 'cache-control': 'public, max-age=86400' } },
  );
}
