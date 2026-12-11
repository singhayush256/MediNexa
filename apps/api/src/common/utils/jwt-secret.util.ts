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

  if (!process.env.DATABASE_URL) {
    throw new Error('FATAL CONFIGURATION ERROR: DATABASE_URL is required in production.');
  }

  if (process.env.DEMO_MODE === 'true') {
    throw new Error('FATAL SECURITY ERROR: DEMO_MODE must not be enabled in production.');
  }
}
