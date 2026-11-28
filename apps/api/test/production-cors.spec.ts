import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as http from 'node:http';
import express from 'express';
import cors from 'cors';
import 'reflect-metadata';

import { isAllowedCorsOrigin } from '../dist/common/utils/cors-origin.util.js';
import { HospitalTenantGuard } from '../dist/common/guards/hospital-tenant.guard.js';

describe('MediNexa Production CORS & Auth Regression Suite', () => {
  it('Allows primary production origin and authorized Vercel preview origin, rejects unknown and arbitrary *.vercel.app origins', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevCors = process.env.CORS_ORIGIN;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.CORS_ORIGIN;

      // Primary & preview authorized origins
      assert.strictEqual(isAllowedCorsOrigin('https://medinexa-medicalweb.vercel.app'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://medinexa-medicalweb.vercel.app/'), true);
      assert.strictEqual(
        isAllowedCorsOrigin('https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app'),
        true,
      );
      assert.strictEqual(isAllowedCorsOrigin('https://medinexa-duplicate.vercel.app'), true);

      // Missing origin (health check / curl / server-to-server)
      assert.strictEqual(isAllowedCorsOrigin(undefined), true);

      // Disallowed origins in production
      assert.strictEqual(isAllowedCorsOrigin('http://medinexa-medicalweb.vercel.app'), false, 'HTTP downgrade must be rejected in production');
      assert.strictEqual(isAllowedCorsOrigin('https://evil-phishing.vercel.app'), false, 'Arbitrary *.vercel.app must be rejected');
      assert.strictEqual(isAllowedCorsOrigin('https://malicious-attacker.com'), false);
      assert.strictEqual(isAllowedCorsOrigin('not-a-valid-url'), false);

      // Explicit CORS_ORIGIN env parsing (ignores trailing slash & path-only entries)
      process.env.CORS_ORIGIN = 'https://custom.medinexa.in/, https://bad.example.com/some/path';
      assert.strictEqual(isAllowedCorsOrigin('https://custom.medinexa.in'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://bad.example.com'), false);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevCors === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = prevCors;
    }
  });

  it('Handles OPTIONS preflight cleanly without HTTP 500 for allowed origins and blocks disallowed origins without 500', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    const app = express();
    app.use(
      cors({
        origin: (origin, callback) => {
          if (isAllowedCorsOrigin(origin)) return callback(null, true);
          return callback(null, false);
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
      }),
    );
    app.get('/api/v1/bed-availability/live', (_req, res) => res.json({ status: 'UNREGISTERED', totalBeds: 0 }));
    app.get('/api/v1/patient-portal/profile', (_req, res) => res.json({ ok: true }));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const previewOrigin = 'https://medinexa-duplicate-jlszke2jb-singhayush256s-projects.vercel.app';
      const primaryOrigin = 'https://medinexa-medicalweb.vercel.app';

      // 1. OPTIONS preflight for /api/v1/bed-availability/live with preview origin
      const preflightBed = await fetch(`${baseUrl}/api/v1/bed-availability/live`, {
        method: 'OPTIONS',
        headers: {
          Origin: previewOrigin,
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'Authorization, Content-Type',
        },
      });
      assert.strictEqual(preflightBed.status, 204);
      assert.strictEqual(preflightBed.headers.get('access-control-allow-origin'), previewOrigin);
      assert.strictEqual(preflightBed.headers.get('access-control-allow-credentials'), 'true');
      assert.ok(preflightBed.headers.get('access-control-allow-headers')?.toLowerCase().includes('authorization'));

      // 2. OPTIONS preflight for /api/v1/patient-portal/profile with primary origin
      const preflightProfile = await fetch(`${baseUrl}/api/v1/patient-portal/profile`, {
        method: 'OPTIONS',
        headers: {
          Origin: primaryOrigin,
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'Authorization, Content-Type',
        },
      });
      assert.strictEqual(preflightProfile.status, 204);
      assert.strictEqual(preflightProfile.headers.get('access-control-allow-origin'), primaryOrigin);

      // 3. Disallowed origin does NOT get Access-Control-Allow-Origin and does NOT return HTTP 500
      const preflightEvil = await fetch(`${baseUrl}/api/v1/bed-availability/live`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-phishing.vercel.app',
          'Access-Control-Request-Method': 'GET',
        },
      });
      assert.notStrictEqual(preflightEvil.status, 500);
      assert.strictEqual(preflightEvil.headers.get('access-control-allow-origin'), null);
    } finally {
      server.close();
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('Preserves JWT enforcement on protected routes while keeping /bed-availability/live publicly readable', () => {
    const guard = new HospitalTenantGuard();
    const makeCtx = (url: string, auth?: string): any => ({
      getHandler: () => () => {},
      getClass: () => class Dummy {},
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          originalUrl: url,
          headers: auth ? { authorization: auth } : {},
        }),
      }),
    });

    // Public live-bed endpoint remains readable
    assert.strictEqual(guard.canActivate(makeCtx('/api/v1/bed-availability/live')), true);

    // Protected routes still reject missing or invalid/expired tokens
    assert.throws(() => guard.canActivate(makeCtx('/api/v1/patient-portal/profile')), /Authentication required/i);
    assert.throws(
      () => guard.canActivate(makeCtx('/api/v1/patient-portal/profile', 'Bearer invalid.jwt.token')),
      /Invalid or expired authentication token/i,
    );
  });
});

