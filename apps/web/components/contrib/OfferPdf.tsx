'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Textarea } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { errorOf, postMultipart } from '@/lib/browser-api';
import { useSession } from '../Session';

const LANGS = ['ar', 'ur', 'fa', 'en'] as const;

/**
 * Readers offer a PDF (spec §8.11). The rights statement is required: the file stays private
 * until an admin records the source and its licence; nothing is published from here.
 */
export function OfferPdf({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const toast = useToast();
  const { user } = useSession();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (!user) return null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await postMultipart('/v1/submissions/pdf', new FormData(form));
      form.reset();
      setSent(true);
      toast(t('pdf.sent'));
    } catch (err) {
      const x = errorOf(err);
      toast(x.status === 413 ? t('pdf.tooLarge') : x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section offer-pdf" aria-labelledby="offer-pdf-h">
      <h2 id="offer-pdf-h">{t('pdf.offer')}</h2>
      <p className="hl-muted">{t('pdf.offerIntro')}</p>
      {sent ? (
        <p role="status" className="offer-pdf__sent">
          {t('pdf.sent')}
        </p>
      ) : null}
      <form className="req-form" onSubmit={submit} data-testid="offer-pdf">
        <Field label={t('pdf.file')} htmlFor="op-file">
          <input id="op-file" name="file" type="file" accept="application/pdf,.pdf" required />
        </Field>
        <Field label={t('pdf.title')} htmlFor="op-title">
          <Input id="op-title" name="title" required maxLength={300} dir="auto" />
        </Field>
        <Field label={t('pdf.author')} htmlFor="op-author">
          <Input id="op-author" name="author" maxLength={300} dir="auto" />
        </Field>
        <Field label={t('pdf.language')} htmlFor="op-lang">
          <select id="op-lang" name="language" className="hl-input" defaultValue="ar">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('pdf.permission')} htmlFor="op-perm">
          <Textarea
            id="op-perm"
            name="permission"
            required
            minLength={3}
            maxLength={2000}
            rows={3}
            placeholder={t('pdf.permissionHint')}
            dir="auto"
          />
        </Field>
        <Field label={t('pdf.licence')} htmlFor="op-licence">
          <Input id="op-licence" name="license" maxLength={300} />
        </Field>
        <Button type="submit" variant="primary" loading={busy}>
          {t('pdf.send')}
        </Button>
      </form>
    </section>
  );
}
