'use client';

import { useState } from 'react';
import { Button } from '@hl/ui';
import { BottomSheet, Modal, Segmented, Tabs, useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';

export function DesignInteractive({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState(false);
  const [langs, setLangs] = useState<('ar' | 'ur' | 'en')[]>(['ar', 'ur']);
  const toast = useToast();
  return (
    <div className="hl-stack">
      <Segmented
        label={t('reader.languages')}
        multiple
        value={langs}
        onChange={setLangs}
        options={[
          { value: 'ar', label: 'ع', lang: 'ar' },
          { value: 'ur', label: 'اُ', lang: 'ur' },
          { value: 'en', label: 'En', lang: 'en' },
        ]}
      />
      <Tabs
        label={t('me.title')}
        tabs={[
          { id: 'b', label: t('me.bookmarks'), panel: <p>{t('me.empty.bookmarks')}</p> },
          { id: 'n', label: t('me.notes'), panel: <p>{t('me.empty.notes')}</p> },
          { id: 'h', label: t('me.history'), panel: <p>{t('me.empty.history')}</p> },
        ]}
      />
      <div className="hl-cluster">
        <Button onClick={() => setSheet(true)}>Sheet</Button>
        <Button onClick={() => setModal(true)}>Modal</Button>
        <Button onClick={() => toast(t('common.copied'))}>Toast</Button>
      </div>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title={t('reader.gradings')}>
        <h3>{t('grade.sahih')}</h3>
        <p>{t('grade.explain.sahih')}</p>
      </BottomSheet>
      <Modal open={modal} onClose={() => setModal(false)} title={t('auth.signIn')}>
        <p>{t('auth.checkEmail')}</p>
        <Button variant="primary" onClick={() => setModal(false)}>
          {t('common.done')}
        </Button>
      </Modal>
    </div>
  );
}
