import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const site = process.env.WEB_URL ?? 'http://localhost:3000';
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: ['/admin', '/*/me', '/*/settings', '/*/design'] },
    ],
    sitemap: `${site}/sitemap.xml`,
  };
}
