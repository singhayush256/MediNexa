import { MetadataRoute } from 'next';
import { OFFICIAL_PRODUCTION_FRONTEND_URL } from '@/lib/domain-config';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = OFFICIAL_PRODUCTION_FRONTEND_URL;
  const publicRoutes = [
    '',
    '/platform',
    '/pricing',
    '/security',
    '/request-demo',
    '/about',
    '/contact',
    '/faq',
    '/status',
    '/privacy',
    '/terms',
    '/nearby-hospitals',
    '/doctors',
  ];

  return publicRoutes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '' ? 'daily' : 'weekly',
    priority: route === '' ? 1.0 : 0.8,
  }));
}
