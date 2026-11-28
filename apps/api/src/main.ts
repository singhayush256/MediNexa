import * as nodeCrypto from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { isAllowedCorsOrigin } from './common/utils/cors-origin.util';
import { RateLimiterGuard } from './common/guards/rate-limiter.guard';
import { HospitalTenantGuard } from './common/guards/hospital-tenant.guard';
import { SecurityAuditInterceptor } from './common/interceptors/security-audit.interceptor';
import { InputSanitizerMiddleware } from './common/middleware/input-sanitizer.middleware';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Register global structured exception filter with error logging
  app.useGlobalFilters(new HttpExceptionFilter());

  // Register global guards: Rate limiting (brute force protection) + Hospital Multi-Tenant Isolation
  app.useGlobalGuards(new RateLimiterGuard(), new HospitalTenantGuard());

  // Register global Zero Trust security audit interceptor (HIPAA / ABDM immutable audit trail)
  app.useGlobalInterceptors(app.get(SecurityAuditInterceptor));

  // Mount global deep input sanitizer middleware against XSS, SQLi, and null bytes
  const sanitizer = new InputSanitizerMiddleware();
  app.use((req: any, res: any, next: any) => sanitizer.use(req, res, next));

  // Enable global DTO validation pipe with strict production parameters
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Set global API prefix to /api/v1
  const apiPrefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(apiPrefix.replace(/^\//, ''));

  // Enterprise Request Correlation ID & Tracing Middleware
  app.use((req: any, res: any, next: any) => {
    const incomingCorrelationId =
      req.headers['x-correlation-id'] ||
      req.headers['x-request-id'] ||
      nodeCrypto.randomUUID();
    req.headers['x-correlation-id'] = incomingCorrelationId;
    res.setHeader('X-Correlation-ID', incomingCorrelationId);
    next();
  });

  // Production Security Headers: HSTS, Anti-Clickjacking, MIME Sniffing & XSS Protection
  app.use((req: any, res: any, next: any) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });

  // Performance Telemetry & Healthcare PHI Cache-Control Middleware
  app.use((req: any, res: any, next: any) => {
    const start = process.hrtime();
    const originalSend = res.send;

    res.send = function (body: any) {
      const diff = process.hrtime(start);
      const timeMs = (diff[0] * 1e3 + diff[1] * 1e-6).toFixed(2);
      if (!res.headersSent) {
        res.setHeader('X-Response-Time', `${timeMs}ms`);
        // Public static resources or public health endpoints
        const isPublicStatic = req.url.startsWith('/public/') || req.url.startsWith('/uploads/') || req.url.endsWith('/health');
        if (isPublicStatic && req.method === 'GET') {
          res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
        } else {
          // Strictly protect PHI, healthcare data, and API responses from shared caching
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      }
      return originalSend.call(this, body);
    };

    next();
  });

  // Resilient route rewrite: support both unprefixed /ai/* and prefixed /api/v1/ai/*
  app.use((req: any, res: any, next: any) => {
    if (req.url && (req.url === '/ai/chat' || req.url.startsWith('/ai/'))) {
      req.url = `/api/v1${req.url}`;
    }
    next();
  });

  // Enable CORS with strict production domain whitelist and local dev support
  app.enableCors({
    origin: (origin, callback) => {
      if (isAllowedCorsOrigin(origin)) {
        return callback(null, true);
      }
      // Reject disallowed origins cleanly without emitting Access-Control-Allow-Origin or throwing HTTP 500
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'Access-Control-Request-Method',
      'Access-Control-Request-Headers',
      'X-Response-Time',
      'X-Correlation-ID',
      'x-correlation-id',
      'X-Request-ID',
    ],
    exposedHeaders: ['X-Response-Time', 'Content-Disposition', 'X-Correlation-ID'],
  });

  const port = process.env.PORT || 3001;
  await app.listen(port, '0.0.0.0');
  console.log(`[MediNexa API] Server started on port ${port} (${process.env.NODE_ENV || 'development'})`);
  console.log(`🚀 MediNexa API backend running on http://0.0.0.0:${port} (${process.env.NODE_ENV || 'development'})`);
  console.log(`🏥 Health check endpoint: http://localhost:${port}/${apiPrefix.replace(/^\//, '')}/health`);
}
bootstrap();
