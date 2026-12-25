import { Bookmark, Share2, Copy } from 'lucide-react';
import {
  BookCard,
  Button,
  Card,
  ChipLink,
  CitationChip,
  Divider,
  EmptyState,
  Field,
  GradingBadge,
  HadithCard,
  HeaderBand,
  Input,
  ListRow,
  SearchBar,
  Skeleton,
  THEMES,
  TranslationBadge,
  Rosette,
} from '@hl/ui';
import { translator } from '@hl/shared';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { DesignInteractive } from './interactive';
import { i18n, localeFrom } from '@/lib/i18n';

export const metadata = { title: 'Design system', robots: { index: false } };

/*
 * Living style guide for the design system. Text samples are UI strings and a short,
 * well-known phrase; no library content is invented here.
 */
export default async function DesignPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const icon = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;
  const grades = ['sahih', 'muwaththaq', 'hasan', 'daif', 'majhul', 'mursal'] as const;
  return (
    <div className="hl-wide">
      <div className="hero-band">
        <HeaderBand />
      </div>
      <header className="page-head">
        <span className="page-head__eyebrow" dir="ltr">
          <bdi>@hl/ui</bdi>
        </span>
        <h1>Design system</h1>
        <ThemeSwitch locale={locale} />
      </header>

      <section className="section">
        <h2>Colour</h2>
        <div className="swatch-row">
          {Object.keys(THEMES.light)
            .filter(
              (k) =>
                typeof THEMES.light[k as keyof typeof THEMES.light] === 'string' &&
                k !== 'shadow' &&
                k !== 'ornamentOpacity',
            )
            .map((k) => (
              <div className="swatch" key={k}>
                <span
                  style={{
                    background: `var(--hl-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)})`,
                  }}
                />
                <p>{k}</p>
              </div>
            ))}
        </div>
      </section>

      <section className="section">
        <h2>Type</h2>
        <p className="hl-ar" lang="ar" dir="rtl">
          بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ
        </p>
        <p className="hl-ur" lang="ur" dir="rtl">
          {translator('ur')('onboarding.1')} {translator('ur')('onboarding.3')}
        </p>
        <p className="hl-en" lang="en">
          The quick brown fox jumps over the lazy dog — reading serif at 19px with 1.65 line-height.
        </p>
        <p className="hl-translit">
          Bismi llāhi r-raḥmāni r-raḥīm · ʿAlī ibn Abī Ṭālib ﷺ (عليه السلام)
        </p>
      </section>

      <section className="section">
        <h2>Buttons</h2>
        <div className="hl-cluster">
          <Button variant="primary">{t('book.start')}</Button>
          <Button>{t('common.download')}</Button>
          <Button variant="ghost">{t('common.more')}</Button>
          <Button variant="primary" loading>
            {t('common.save')}
          </Button>
          <Button disabled>{t('common.share')}</Button>
          <Button icon variant="ghost" aria-label={t('reader.bookmark')}>
            <Bookmark {...icon} />
          </Button>
        </div>
      </section>

      <section className="section">
        <h2>Inputs</h2>
        <div className="hl-stack" style={{ maxWidth: 420 }}>
          <SearchBar label={t('search.placeholder')} placeholder={t('search.placeholder')} />
          <Field label={t('auth.email')} htmlFor="d-email">
            <Input id="d-email" type="email" placeholder="name@example.com" />
          </Field>
          <Field label={t('auth.password')} htmlFor="d-pw" error={t('auth.invalid')}>
            <Input id="d-pw" type="password" invalid aria-describedby="d-pw-error" />
          </Field>
        </div>
      </section>

      <section className="section">
        <h2>Chips & badges</h2>
        <div className="hl-cluster">
          <ChipLink href="#" pressed>
            {t('cat.hadith')}
          </ChipLink>
          <ChipLink href="#">{t('cat.fiqh')}</ChipLink>
          <ChipLink href="#">{t('cat.history')}</ChipLink>
        </div>
        <div className="hl-cluster">
          {grades.map((g) => (
            <GradingBadge
              key={g}
              code={g}
              label={t(`grade.${g}`)}
              title={t(`grade.explain.${g}`)}
            />
          ))}
        </div>
        <div className="hl-cluster">
          {(['published', 'community', 'machine_pending', 'machine_approved'] as const).map((k) => (
            <TranslationBadge key={k} kind={k} label={t(`tr.${k}`)} />
          ))}
          <CitationChip href="#">Al-Kafi › Vol. 1 › #1</CitationChip>
        </div>
      </section>

      <section className="section">
        <h2>Cards</h2>
        <div className="hl-grid">
          <BookCard href="#" slug="al-kafi" title="Al-Kafi" titleAr="الكافي" author="al-Kulayni" />
          <BookCard
            href="#"
            slug="nahj-al-balagha"
            title="Nahj al-Balagha"
            titleAr="نهج البلاغة"
            author="al-Sharif al-Radi"
          />
          <BookCard
            href="#"
            slug="al-khisal"
            title="Al-Khisal"
            titleAr="الخصال"
            author="al-Saduq"
          />
          <BookCard
            href="#"
            slug="kamil-al-ziyarat"
            title="Kamil al-Ziyarat"
            titleAr="كامل الزيارات"
          />
        </div>
        <HadithCard
          number="#1"
          showChainLabel={t('reader.showChain')}
          isnadAr="[نموذج] عَنْ فُلَانٍ عَنْ فُلَانٍ"
          matnAr="[نموذج] نَصُّ الْحَدِيثِ"
          translations={[
            {
              lang: 'ur',
              text: '[نمونہ] حدیث کا متن',
              badge: <TranslationBadge kind="machine_pending" label={t('tr.machine_pending')} />,
            },
            {
              lang: 'en',
              text: '[Sample] The text of the hadith.',
              badge: <TranslationBadge kind="published" label={t('tr.published')} />,
            },
          ]}
          badges={<GradingBadge code="sahih" label={t('grade.sahih')} />}
          actions={
            <>
              <Button size="sm" variant="ghost">
                <Bookmark {...icon} /> {t('reader.bookmark')}
              </Button>
              <Button size="sm" variant="ghost">
                <Copy {...icon} /> {t('common.copy')}
              </Button>
              <Button size="sm" variant="ghost">
                <Share2 {...icon} /> {t('common.share')}
              </Button>
            </>
          }
        />
        <Card>
          <ul className="hl-list">
            <ListRow href="#" title={t('book.chapters')} subtitle="12" meta="1" />
            <ListRow href="#" title="باب" lang="ar" dir="rtl" meta="2" />
          </ul>
        </Card>
      </section>

      <section className="section">
        <h2>States</h2>
        <Skeleton lines={4} label={t('common.loading')} />
        <EmptyState title={t('me.empty.bookmarks')} />
        <Divider />
        <Rosette />
      </section>

      <section className="section">
        <h2>Overlays</h2>
        <DesignInteractive locale={locale} />
      </section>
    </div>
  );
}
