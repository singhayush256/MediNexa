import { Controller, Get, ForbiddenException } from '@nestjs/common';

export function buildOpenApiDocument() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'MediNexa Enterprise Healthcare SaaS API',
      version: '1.0.0',
      description: 'Multi-tenant hospital operations, EHR, telemedicine, billing, and clinical API.',
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'medinexa_access_token' },
      },
      schemas: {
        PaginatedMeta: {
          type: 'object',
          properties: {
            page: { type: 'integer' },
            limit: { type: 'integer' },
            total: { type: 'integer' },
            totalPages: { type: 'integer' },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            statusCode: { type: 'integer' },
            message: { type: 'string' },
            correlationId: { type: 'string' },
          },
        },
      },
    },
    paths: {
      '/health': { get: { summary: 'Gateway & DB health check', responses: { '200': { description: 'OK' } } } },
      '/auth/login': { post: { summary: 'Authenticate user and issue JWT + HttpOnly cookies', responses: { '200': { description: 'Authenticated' } } } },
      '/auth/refresh': { post: { summary: 'Rotate refresh token', responses: { '200': { description: 'Rotated' } } } },
      '/appointments': { get: { summary: 'List tenant-scoped appointments', security: [{ bearerAuth: [] }] } },
      '/telemedicine/my-sessions': { get: { summary: 'List authorized telemedicine sessions', security: [{ bearerAuth: [] }] } },
      '/payments/create-order': { post: { summary: 'Create server-validated payment order', security: [{ bearerAuth: [] }] } },
      '/payments/verify': { post: { summary: 'Verify payment & notify doctor', security: [{ bearerAuth: [] }] } },
      '/payments/webhooks/razorpay': { post: { summary: 'Signed Razorpay clinical webhook', responses: { '200': { description: 'Processed' } } } },
    },
  };
}

@Controller('docs')
export class OpenApiController {
  @Get('openapi.json')
  getOpenApiSpec() {
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_OPENAPI !== 'true') {
      throw new ForbiddenException('OpenAPI specification is disabled in production.');
    }
    return buildOpenApiDocument();
  }
}
