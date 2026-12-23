'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button, EmptyState, Field, Input, Skeleton } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf, postMultipart } from '@/lib/browser-api';
import { useSession } from '../Session';
import { useAct, useLoad } from './use';

type Track = ApiResponse<'adminListAudio'>['items'][number];
const LANGS = ['ar', 'ur', 'en'] as const;

/**
 * Narrations (spec §8.5 / M12): upload a recording of a passage, review what is waiting, and queue
 * synthetic speech for a book. Uploads stay hidden until a reviewer approves them.
 */
export function AudioAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const { user } = useSession();
  const { data, reload } = useLoad(() =>
    browserApi().GET('/v1/admin/audio', { params: { query: { status: 'pending' } } }),
  );
  const decide = async (x: Track, action: 'approve' | 'reject') => {
    const ok = await act(
      browserApi().POST('/v1/admin/audio/{id}/decision', {
        params: { path: { id: x.id } },
        body: { action },
      }),
    );
    if (ok) void reload();
  };
  return (
    <>
      <p className="hl-muted">{t('adminAudio.intro')}</p>
      <UploadForm locale={locale} onDone={() => void reload()} />
      <section className="section">
        <h2>{t('adminAudio.pending')}</h2>
        {!data ? (
          <Skeleton lines={4} />
        ) : !data.items.length ? (
          <EmptyState title={t('adminAudio.empty')} />
        ) : (
          <ul className="admin-list" data-testid="audio-queue">
            {data.items.map((x) => (
              <li key={x.id} className="hl-card admin-audio">
                <div className="hl-cluster" style={{ justifyContent: 'space-between' }}>
                  <strong>
                    <Link href={`/${locale}/hadith/${x.entityId}`}>
                      {x.entityType} {x.entityId}
                    </Link>{' '}
                    · {x.lang} · {x.narrator}
                  </strong>
                  <span className="hl-muted">{x.uploadedBy}</span>
                </div>
                <audio controls preload="none" src={`/api${x.url}`} />
                <p className="hl-muted" style={{ margin: 0 }}>
                  {x.license}
                </p>
                <div className="hl-cluster">
                  <Button variant="primary" onClick={() => void decide(x, 'approve')}>
                    {t('adminAudio.approve')}
                  </Button>
                  <Button variant="ghost" onClick={() => void decide(x, 'reject')}>
                    {t('adminAudio.reject')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {user?.role === 'admin' ? <TtsForm locale={locale} /> : null}
    </>
  );
}

function UploadForm({ locale, onDone }: { locale: Locale; onDone: () => void }) {
  const t = translator(locale);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    fd.set('entityType', 'hadith');
    setBusy(true);
    try {
      await postMultipart('/v1/admin/audio', fd);
      toast(t('adminAudio.uploaded'));
      form.reset();
      onDone();
    } catch (err) {
      toast(errorOf(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="admin-form admin-upload" onSubmit={submit} data-testid="audio-upload">
      <h2>{t('adminAudio.upload')}</h2>
      <div className="admin-form__grid">
        <Field label={t('adminAudio.file')} htmlFor="au-file">
          <input id="au-file" name="file" type="file" accept="audio/*" required />
        </Field>
        <Field label={t('adminAudio.hadithId')} htmlFor="au-id">
          <Input id="au-id" name="entityId" inputMode="numeric" pattern="[0-9]+" required />
        </Field>
        <Field label={t('adminAudio.lang')} htmlFor="au-lang">
          <select id="au-lang" name="lang" className="hl-input" defaultValue="ar">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('adminAudio.narrator')} htmlFor="au-narrator">
          <Input id="au-narrator" name="narratorName" required maxLength={200} />
        </Field>
        <Field label={t('adminAudio.license')} htmlFor="au-license">
          <Input id="au-license" name="license" required minLength={3} maxLength={500} />
        </Field>
      </div>
      <Button type="submit" variant="primary" loading={busy}>
        {t('adminAudio.upload')}
      </Button>
    </form>
  );
}

function TtsForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    await act(
      browserApi().POST('/v1/admin/tts', {
        body: {
          lang: String(f.get('lang')) as (typeof LANGS)[number],
          book: String(f.get('book')),
          limit: Number(f.get('limit')) || 100,
        },
      }),
      t('adminAudio.queued'),
    );
    setBusy(false);
  }
  return (
    <form className="admin-form section" onSubmit={submit}>
      <h2>{t('adminAudio.tts')}</h2>
      <p className="hl-muted">{t('adminAudio.ttsHelp')}</p>
      <div className="admin-form__grid">
        <Field label={t('adminAudio.book')} htmlFor="tts-book">
          <Input id="tts-book" name="book" required defaultValue="al-kafi" />
        </Field>
        <Field label={t('adminAudio.lang')} htmlFor="tts-lang">
          <select id="tts-lang" name="lang" className="hl-input" defaultValue="ar">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('adminAudio.limit')} htmlFor="tts-limit">
          <Input id="tts-limit" name="limit" type="number" min={1} max={5000} defaultValue={100} />
        </Field>
      </div>
      <Button type="submit" loading={busy}>
        {t('adminAudio.queue')}
      </Button>
    </form>
  );
}
