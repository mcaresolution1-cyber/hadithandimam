'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Button, EmptyState, ListRow } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { downloadPack, listPacks, removePack, stalePacks } from '@/lib/offline';
import type { PackRecord } from '@/lib/local-db';

export function formatSize(bytes: number, locale: Locale) {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1_048_576)} MB`;
}

/** Books saved on this device: size, version, update when the server has a newer one, remove. */
export function Downloads({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [packs, setPacks] = useState<PackRecord[] | null>(null);
  const [stale, setStale] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [quota, setQuota] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    void listPacks().then(setPacks);
    if (navigator.onLine) void stalePacks().then((s) => setStale(new Set(s)));
    void navigator.storage
      ?.estimate?.()
      .then((e) => setQuota({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, []);

  if (packs === null) return null;
  return (
    <div className="hl-stack">
      {quota ? (
        <p className="hl-muted" style={{ margin: 0 }}>
          {/* Figures with Latin units: isolate them so RTL pages don't reorder the parts. */}
          <bdi dir="ltr">
            {formatSize(quota.usage, locale)} / {formatSize(quota.quota, locale)}
          </bdi>
        </p>
      ) : null}
      {packs.length === 0 ? <EmptyState title={t('me.empty.downloads')} /> : null}
      <ul className="hl-list" data-testid="downloads">
        {packs.map((p) => (
          <ListRow
            key={p.key}
            title={
              <Link href={`/${locale}/book/${p.slug}${p.volume ? `/${p.volume}` : ''}`}>
                {p.title}
              </Link>
            }
            subtitle={
              <>
                <bdi dir="ltr">{`${formatSize(p.bytes, locale)} · v${p.version}`}</bdi>
                {` · ${new Date(p.savedAt).toLocaleDateString(locale)}`}
                {stale.has(p.key) ? ` · ${t('offline.updateAvailable')}` : ''}
              </>
            }
            meta={
              <span className="hl-cluster" style={{ flexWrap: 'nowrap' }}>
                {stale.has(p.key) && (
                  <Button
                    icon
                    size="sm"
                    variant="ghost"
                    aria-label={t('offline.update')}
                    loading={busy === p.key}
                    onClick={async () => {
                      setBusy(p.key);
                      try {
                        const rec = await downloadPack(p.slug, p.title, p.volume ?? undefined);
                        setPacks((x) => (x ?? []).map((y) => (y.key === p.key ? rec : y)));
                        setStale((s) => new Set([...s].filter((k) => k !== p.key)));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    <RefreshCw size={18} strokeWidth={1.5} aria-hidden />
                  </Button>
                )}
                <Button
                  icon
                  size="sm"
                  variant="ghost"
                  aria-label={`${t('common.delete')}: ${p.title}`}
                  onClick={async () => {
                    await removePack(p.key);
                    setPacks((x) => (x ?? []).filter((y) => y.key !== p.key));
                  }}
                >
                  <Trash2 size={18} strokeWidth={1.5} aria-hidden />
                </Button>
              </span>
            }
          />
        ))}
      </ul>
    </div>
  );
}
