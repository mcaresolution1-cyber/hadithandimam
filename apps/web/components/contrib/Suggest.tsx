'use client';

import { useState } from 'react';
import { PencilLine } from 'lucide-react';
import { Button, ButtonLink, Field, Textarea } from '@hl/ui';
import { Modal, Segmented, useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { unwrap } from '@hl/api-client';
import { browserApi, errorOf } from '@/lib/browser-api';
import { useSession } from '../Session';

const icon = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;
const FIELDS = ['arabic', 'translation', 'grading', 'reference', 'other'] as const;
type Field = (typeof FIELDS)[number];

export interface SuggestTranslation {
  id: number;
  lang: string;
  translator: string | null;
  origin: 'published' | 'machine' | 'community';
}

/**
 * "Suggest a correction": readers send a correction or their own translation. It lands in the
 * reviewers' queue and nothing changes until a reviewer approves it (spec §7.6).
 */
export function SuggestButton({
  locale,
  entity,
  translations = [],
  compact = false,
}: {
  locale: Locale;
  entity: { type: 'hadith' | 'ayah' | 'dua'; id: number };
  translations?: SuggestTranslation[];
  compact?: boolean;
}) {
  const t = translator(locale);
  const toast = useToast();
  const { user, loading } = useSession();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'correction' | 'translation'>('correction');
  const [field, setField] = useState<Field>('translation');
  const [target, setTarget] = useState<number | ''>(translations[0]?.id ?? '');
  const [lang, setLang] = useState<'ur' | 'en'>(locale === 'en' ? 'en' : 'ur');
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = t('contrib.suggest');

  if (!loading && !user)
    return compact ? null : (
      <ButtonLink
        size="sm"
        variant="ghost"
        href={`/${locale}/signin?next=${encodeURIComponent(typeof location === 'undefined' ? '' : location.pathname)}`}
        title={t('contrib.signIn')}
      >
        <PencilLine {...icon} /> {label}
      </ButtonLink>
    );

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body =
        kind === 'translation'
          ? {
              kind,
              entityType: entity.type,
              entityId: entity.id,
              lang,
              text,
              note: note || undefined,
            }
          : field === 'translation' && target
            ? {
                kind,
                entityType: 'translation' as const,
                entityId: target,
                field,
                suggested: text,
                note: note || undefined,
              }
            : {
                kind,
                entityType: entity.type,
                entityId: entity.id,
                field,
                suggested: text,
                note: note || undefined,
              };
      await unwrap(browserApi().POST('/v1/submissions', { body }));
      setOpen(false);
      setText('');
      setNote('');
      toast(t('contrib.sent'));
    } catch (err) {
      setError(errorOf(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setOpen(true)}
        aria-label={compact ? label : undefined}
        disabled={loading}
      >
        <PencilLine {...icon} />{' '}
        {compact ? <span className="hl-visually-hidden">{label}</span> : label}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={label}>
        <form className="contrib-form" onSubmit={send}>
          <p className="contrib-form__hint">{t('contrib.reviewFirst')}</p>
          <Segmented
            label={label}
            value={[kind]}
            onChange={([k]) => setKind(k!)}
            options={[
              { value: 'correction', label: t('contrib.kind.correction') },
              { value: 'translation', label: t('contrib.kind.translation') },
            ]}
          />
          {kind === 'correction' ? (
            <>
              <Field label={t('contrib.field')} htmlFor="sg-field">
                <select
                  id="sg-field"
                  className="hl-input"
                  value={field}
                  onChange={(e) => setField(e.target.value as Field)}
                >
                  {FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {t(`contrib.field.${f}`)}
                    </option>
                  ))}
                </select>
              </Field>
              {field === 'translation' && translations.length > 1 ? (
                <Field label={t('contrib.kind.translation')} htmlFor="sg-target">
                  <select
                    id="sg-target"
                    className="hl-input"
                    value={target}
                    onChange={(e) => setTarget(Number(e.target.value))}
                  >
                    {translations.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.lang.toUpperCase()} ·{' '}
                        {x.translator ??
                          t(`tr.${x.origin === 'machine' ? 'machine_pending' : x.origin}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </>
          ) : (
            <Field label={t('contrib.language')} htmlFor="sg-lang">
              <select
                id="sg-lang"
                className="hl-input"
                value={lang}
                onChange={(e) => setLang(e.target.value as 'ur' | 'en')}
              >
                <option value="ur">اردو</option>
                <option value="en">English</option>
              </select>
            </Field>
          )}
          <Field
            label={kind === 'translation' ? t('contrib.yourTranslation') : t('contrib.suggested')}
            htmlFor="sg-text"
          >
            <Textarea
              id="sg-text"
              required
              rows={6}
              maxLength={kind === 'translation' ? 20000 : 8000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              dir="auto"
              lang={kind === 'translation' ? lang : field === 'arabic' ? 'ar' : undefined}
            />
          </Field>
          <Field label={t('contrib.note')} htmlFor="sg-note">
            <Textarea
              id="sg-note"
              rows={2}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              dir="auto"
            />
          </Field>
          {error ? (
            <p role="alert" className="contrib-form__error">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" disabled={busy || !text.trim()}>
            {t('contrib.send')}
          </Button>
        </form>
      </Modal>
    </>
  );
}
