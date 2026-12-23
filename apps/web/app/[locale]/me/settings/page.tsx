import { permanentRedirect } from 'next/navigation';
import { localeFrom } from '@/lib/i18n';

/** Settings live at /[locale]/settings; this older address points there. */
export default async function MeSettings({ params }: { params: Promise<{ locale: string }> }) {
  permanentRedirect(`/${await localeFrom(params)}/settings`);
}
