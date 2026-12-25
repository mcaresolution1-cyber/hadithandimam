import type { Locale } from '@hl/shared';

type Kind = 'verify' | 'reset';

const T: Record<
  Locale,
  Record<
    Kind,
    (a: { app: string; link: string; code: string; mins: number }) => {
      subject: string;
      text: string;
    }
  >
> = {
  en: {
    verify: ({ app, link, code, mins }) => ({
      subject: `Confirm your email for ${app}`,
      text: `Assalamu alaykum,\n\nConfirm your email by opening this link:\n${link}\n\nOr enter this code in the app: ${code} (valid for ${mins} minutes).\n\nIf you did not create an account, ignore this email.\n\n${app}`,
    }),
    reset: ({ app, link, code, mins }) => ({
      subject: `Reset your ${app} password`,
      text: `Assalamu alaykum,\n\nTo choose a new password, open this link:\n${link}\n\nOr enter this code in the app: ${code} (valid for ${mins} minutes).\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\n${app}`,
    }),
  },
  ur: {
    verify: ({ app, link, code, mins }) => ({
      subject: `${app}: اپنی ای میل کی تصدیق کریں`,
      text: `السلام علیکم،\n\nاپنی ای میل کی تصدیق کے لیے یہ لنک کھولیں:\n${link}\n\nیا ایپ میں یہ کوڈ درج کریں: ${code} (${mins} منٹ تک کارآمد)\n\nاگر آپ نے اکاؤنٹ نہیں بنایا تو اس ای میل کو نظر انداز کریں۔\n\n${app}`,
    }),
    reset: ({ app, link, code, mins }) => ({
      subject: `${app}: پاس ورڈ ری سیٹ کریں`,
      text: `السلام علیکم،\n\nنیا پاس ورڈ منتخب کرنے کے لیے یہ لنک کھولیں:\n${link}\n\nیا ایپ میں یہ کوڈ درج کریں: ${code} (${mins} منٹ تک کارآمد)\n\nاگر آپ نے یہ درخواست نہیں کی تو اس ای میل کو نظر انداز کریں۔\n\n${app}`,
    }),
  },
  ar: {
    verify: ({ app, link, code, mins }) => ({
      subject: `${app}: تأكيد بريدك الإلكتروني`,
      text: `السلام عليكم،\n\nلتأكيد بريدك افتح هذا الرابط:\n${link}\n\nأو أدخل هذا الرمز في التطبيق: ${code} (صالح لمدة ${mins} دقائق)\n\nإن لم تنشئ حسابًا فتجاهل هذه الرسالة.\n\n${app}`,
    }),
    reset: ({ app, link, code, mins }) => ({
      subject: `${app}: إعادة تعيين كلمة المرور`,
      text: `السلام عليكم،\n\nلاختيار كلمة مرور جديدة افتح هذا الرابط:\n${link}\n\nأو أدخل هذا الرمز في التطبيق: ${code} (صالح لمدة ${mins} دقائق)\n\nإن لم تطلب ذلك فتجاهل هذه الرسالة.\n\n${app}`,
    }),
  },
};

export const authEmail = (
  locale: Locale,
  kind: Kind,
  a: { app: string; link: string; code: string; mins: number },
) => T[locale][kind](a);
