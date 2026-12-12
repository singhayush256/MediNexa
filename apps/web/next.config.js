/** @type {import('next').NextConfig} */
const defaultApiUrl = process.env.NODE_ENV === 'production'
  ? ''
  : 'http://localhost:3001/api/v1';
const apiUrl = (process.env.NEXT_PUBLIC_API_URL || defaultApiUrl).replace(/\/$/, '');
const defaultAppUrl = process.env.NODE_ENV === 'production'
  ? 'https://medinexa-medicalweb.vercel.app'
  : 'http://localhost:3000';
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || defaultAppUrl).replace(/\/$/, '');

const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block',
  },
  {
    key: 'Referrer-Policy',
    value: 'origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(self), geolocation=(self)',
  },
  {
    key: 'Content-Security-Policy',
    value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss: http://localhost:* ws://localhost:*; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';",
  },
];

const nextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: apiUrl,
    NEXT_PUBLIC_APP_URL: appUrl,
  },
  reactStrictMode: true,
  poweredByHeader: false,
  swcMinify: true,
  transpilePackages: ['@medinexa/types', '@medinexa/validation'],
  eslint: {
    // ESLint 9 flat config (eslint.config.mjs) runs via `npm run lint --workspace=@medinexa/web` in CI;
    // Next 14's built-in lint runner passes ESLint 8 options (`useEslintrc`, `extensions`) that fail on ESLint 9.
    ignoreDuringBuilds: true,
  },
  compiler: {
    removeConsole:
      process.env.NODE_ENV === 'production'
        ? { exclude: ['error', 'warn'] }
        : false,
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 86400,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/favicon.ico',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/bed%20booking',
        destination: '/bed-booking',
        permanent: true,
      },
      {
        source: '/bed booking',
        destination: '/bed-booking',
        permanent: true,
      },
      {
        source: '/dashboard/hr',
        destination: '/dashboard/hrms',
        permanent: false,
      },
      {
        source: '/dashboard/ipd',
        destination: '/dashboard/hospital/beds',
        permanent: false,
      },
      {
        source: '/dashboard/ambulance',
        destination: '/dashboard/emergency-ambulance',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    if (!apiUrl) return [];
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiUrl}/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
