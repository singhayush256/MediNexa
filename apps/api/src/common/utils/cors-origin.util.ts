/**
 * Normalizes a configured origin string to `<scheme>://<host>[:port]` without trailing slashes or paths.
 */
function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.pathname && parsed.pathname !== '/') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Shared CORS Origin Whitelist Validator for Production and Staging
 */
export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) {
    return true; // Allow non-browser callers (curl, server-to-server, health probes)
  }

  const isProduction = process.env.NODE_ENV === 'production';

  let url: URL;
  try {
    url = new URL(origin.trim().replace(/\/+$/, ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }
  } catch {
    // Malformed origin
    return false;
  }

  const normalizedIncoming = url.origin.toLowerCase();
  const host = url.hostname.toLowerCase();

  // Check against explicit comma-separated CORS_ORIGIN if set (exact scheme + host[:port], no wildcard)
  if (process.env.CORS_ORIGIN && process.env.CORS_ORIGIN !== '*') {
    const allowed = process.env.CORS_ORIGIN.split(',')
      .map((o) => normalizeOrigin(o))
      .filter((o): o is string => Boolean(o));
    if (allowed.includes(normalizedIncoming)) {
      return true;
    }
  }

  // Trusted MediNexa enterprise domain origins (HTTPS required in production)
  if (
    (!isProduction || url.protocol === 'https:') &&
    (host === 'medinexa.com' ||
      host.endsWith('.medinexa.com') ||
      host === 'medinexa.health' ||
      host.endsWith('.medinexa.health') ||
      host === 'medinexa.in' ||
      host.endsWith('.medinexa.in'))
  ) {
    return true;
  }

  // Explicit authorized deployment origins (HTTPS required in production; no arbitrary *.vercel.app wildcards)
  const explicitTrustedDeployments = [
    'medinexa-medicalweb.vercel.app',
    'medinexa-duplicate.vercel.app',
    'medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app',
    'medi-nexa-web-nu.vercel.app',
    'medinexa-web.vercel.app',
    'medinexa.vercel.app',
    'medinexa-staging-api.onrender.com',
  ];
  if ((!isProduction || url.protocol === 'https:') && explicitTrustedDeployments.includes(host)) {
    return true;
  }

  // Development-only origins
  if (!isProduction && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }

  // In non-production, if CORS_ORIGIN is unset or wildcard, permit for local debugging
  if (!isProduction && (!process.env.CORS_ORIGIN || process.env.CORS_ORIGIN === '*')) {
    return true;
  }

  return !isProduction;
}
