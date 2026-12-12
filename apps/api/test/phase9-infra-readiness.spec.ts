import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { HealthController } from '../dist/health/health.controller.js';
import { validateProductionEnvironment } from '../dist/common/utils/jwt-secret.util.js';

describe('Phase 9: Production Readiness Probe & Startup Env Validation', () => {
  it('1. HealthController.getReadiness returns 503 when storage is unconfigured in production even if DB responds', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevStorage = process.env.STORAGE_PROVIDER;
    process.env.NODE_ENV = 'production';
    delete process.env.STORAGE_PROVIDER;

    try {
      const prisma: any = { $queryRaw: async () => [{ '?column?': 1 }] };
      const controller = new HealthController(prisma);

      await assert.rejects(
        () => controller.getReadiness(),
        (err: any) => err?.getStatus?.() === 503 && err?.getResponse?.()?.status === 'not_ready',
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
      else process.env.STORAGE_PROVIDER = prevStorage;
    }
  });

  it('2. HealthController.getReadiness returns ok in production when DB and private supabase storage are configured', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevStorage = process.env.STORAGE_PROVIDER;
    const prevSupaUrl = process.env.SUPABASE_URL;
    const prevSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevRedis = process.env.REDIS_URL;

    process.env.NODE_ENV = 'production';
    process.env.STORAGE_PROVIDER = 'supabase';
    process.env.SUPABASE_URL = 'https://vault.example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic_service_role_key_placeholder';
    delete process.env.REDIS_URL;

    try {
      const prisma: any = { $queryRaw: async () => [{ '?column?': 1 }] };
      const controller = new HealthController(prisma);
      const res = await controller.getReadiness();
      assert.strictEqual(res.status, 'ok');
      assert.strictEqual(res.storage.configured, true);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
      else process.env.STORAGE_PROVIDER = prevStorage;
      if (prevSupaUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevSupaUrl;
      if (prevSupaKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaKey;
      if (prevRedis !== undefined) process.env.REDIS_URL = prevRedis;
    }
  });

  it('3. validateProductionEnvironment fails closed when mandatory production dependencies are absent', () => {
    const snapshot = { ...process.env };
    try {
      process.env.NODE_ENV = 'production';
      process.env.STRICT_PRODUCTION_ENV = 'true';
      process.env.JWT_SECRET = 'A_Very_Strong_Random_Production_Secret_Key_2026_XYZ';
      process.env.JWT_REFRESH_SECRET = 'Another_Strong_Refresh_Secret_Key_2026_ABCDEF';
      process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
      process.env.DIRECT_URL = 'postgresql://user:pass@localhost:5432/db';
      process.env.DEMO_MODE = 'false';
      process.env.DEMO_PAYMENT_MODE = 'false';
      process.env.STORAGE_PROVIDER = 'local';

      assert.throws(() => validateProductionEnvironment(), /Private remote STORAGE_PROVIDER/);

      process.env.STORAGE_PROVIDER = 'supabase';
      process.env.SUPABASE_URL = 'https://vault.example.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic_key';
      delete process.env.RAZORPAY_KEY_ID;
      assert.throws(() => validateProductionEnvironment(), /RAZORPAY_KEY_ID/);

      process.env.RAZORPAY_KEY_ID = 'rzp_live_placeholder';
      process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_placeholder';
      assert.doesNotThrow(() => validateProductionEnvironment());
    } finally {
      process.env = snapshot;
    }
  });
});
