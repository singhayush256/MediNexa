const LEGACY_DEV_SECRET = 'medinexa-dev-jwt-secret-key-change-in-production-day2';

/**
 * Resolves the authoritative JWT signing/verification secret.
 * Fails closed in production and staging when JWT_SECRET is absent, weak, or uses the legacy dev string.
 */
export function getJwtSecret(overrideSecret?: string | null): string {
  const secret = (overrideSecret ?? process.env.JWT_SECRET ?? '').trim();
  const env = (process.env.NODE_ENV || 'development').toLowerCase();
  const isStrictEnv = env === 'production' || env === 'staging';

  if (isStrictEnv) {
    if (!secret || secret === LEGACY_DEV_SECRET || secret.length < 32) {
      throw new Error(
        `FATAL SECURITY ERROR: JWT_SECRET must be explicitly configured (>= 32 chars, non-default) in ${env} mode.`,
      );
    }
    return secret;
  }

  return secret || LEGACY_DEV_SECRET;
}

/**
 * Validates critical security environment variables at API startup in production.
 */
export function validateProductionEnvironment(): void {
  if (process.env.NODE_ENV !== 'production') return;

  getJwtSecret();

  if (process.env.DEMO_MODE === 'true' || process.env.DEMO_PAYMENT_MODE === 'true') {
    throw new Error('FATAL SECURITY ERROR: DEMO_MODE must not be enabled in production (including DEMO_PAYMENT_MODE).');
  }

  if (!process.env.DATABASE_URL) {
    throw new Error('FATAL CONFIGURATION ERROR: DATABASE_URL is required in production.');
  }

  if (process.env.STRICT_PRODUCTION_ENV !== 'true') {
    return;
  }

  const refreshSecret = (process.env.JWT_REFRESH_SECRET || '').trim();
  if (!refreshSecret || refreshSecret === LEGACY_DEV_SECRET || refreshSecret.length < 32) {
    throw new Error('FATAL SECURITY ERROR: JWT_REFRESH_SECRET (>= 32 chars) is required in production.');
  }

  if (!process.env.DIRECT_URL) {
    throw new Error('FATAL CONFIGURATION ERROR: DIRECT_URL is required in production.');
  }

  const storageProvider = (process.env.STORAGE_PROVIDER || 'disabled').toLowerCase();
  if (storageProvider === 'local' || storageProvider === 'disabled') {
    throw new Error('FATAL CONFIGURATION ERROR: Private remote STORAGE_PROVIDER (supabase or r2) is required in production.');
  }
  if (storageProvider === 'supabase' && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error('FATAL CONFIGURATION ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for supabase storage.');
  }
  if (
    storageProvider === 'r2' &&
    (!process.env.CLOUDFLARE_R2_ACCOUNT_ID ||
      !process.env.CLOUDFLARE_R2_ACCESS_KEY_ID ||
      !process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ||
      !process.env.CLOUDFLARE_R2_BUCKET)
  ) {
    throw new Error('FATAL CONFIGURATION ERROR: CLOUDFLARE_R2_* credentials are required for r2 storage.');
  }

  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new Error('FATAL CONFIGURATION ERROR: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required in production.');
  }
}
