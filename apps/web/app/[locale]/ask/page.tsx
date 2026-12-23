import { HeaderBand } from '@hl/ui';
import { AskChat } from '@/components/ask/AskChat';
import { i18n, localeFrom } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';

type Params = Promise<{ locale: string }>;
type SP = Promise<{ about?: string; c?: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('ask.title'), robots: { index: false, follow: true } };
}

export default async function AskPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SP;
}) {
  const locale = await localeFrom(params);
  const sp = await searchParams;
  const about = /^hadith:\d+$/.test(sp.about ?? '') ? sp.about! : null;
  const conversation = /^[0-9a-f-]{36}$/.test(sp.c ?? '') ? sp.c! : null;
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="search" />
      <HeaderBand />
      <AskChat locale={locale} about={about} conversation={conversation} />
    </div>
  );
}
