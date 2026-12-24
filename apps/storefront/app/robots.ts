import type { MetadataRoute } from 'next';
import { getStore } from '@/lib/api';
import { siteOrigin } from '@/lib/seo';

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!(await getStore())) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/cart',
        '/checkout',
        '/account',
        '/search',
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/track-order',
      ],
    },
    sitemap: `${await siteOrigin()}/sitemap.xml`,
  };
}
