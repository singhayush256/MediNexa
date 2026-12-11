import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';

import { EhrService } from '../dist/ehr/ehr.service.js';
import { TelemedicineService } from '../dist/telemedicine/telemedicine.service.js';
import { AppointmentService } from '../dist/appointment/appointment.service.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { extractAuthContext, assertFacilityAccess } from '../dist/common/context/request-context.js';
import { buildPaginatedResponse } from '../dist/common/dto/pagination-query.dto.js';
import { TransactionalOutboxService } from '../dist/common/events/transactional-outbox.service.js';
import { ClinicalEventBusService } from '../dist/common/events/clinical-event-bus.service.js';
import { buildOpenApiDocument } from '../dist/common/docs/openapi.controller.js';
import { RoleCode } from '@medinexa/types';

// @ts-ignore
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Phase 2 Database Integrity & Backend Architecture Stabilization Suite', () => {
  it('1. Migration 20261211000000_add_refresh_tokens_and_outbox is backward-compatible (IF NOT EXISTS)', () => {
    const migPath = path.resolve(
      __dirname,
      '../../../database/prisma/migrations/20261211000000_add_refresh_tokens_and_outbox/migration.sql',
    );
    const sql = fs.readFileSync(migPath, 'utf8');
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "user_refresh_tokens"'));
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "domain_outbox_events"'));
    assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS "idx_audit_events_action_resource"'));
  });

  it('2. PrismaService.ensureDatabaseSchema skips runtime DDL in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      let executed = false;
      const fakePrisma = Object.create(PrismaService.prototype);
      fakePrisma.logger = { log: () => {}, warn: () => {}, debug: () => {} };
      fakePrisma.$executeRawUnsafe = async () => {
        executed = true;
      };
      await fakePrisma.ensureDatabaseSchema();
      assert.strictEqual(executed, false, 'Production must NOT execute runtime DDL');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('3. EhrService.finalizeConsultation fails closed instead of falling back to findFirst() or demo-p-01', async () => {
    const ehr = new EhrService({
      doctorProfile: { findUnique: async () => ({ departmentId: 'DEPT_1', facilityId: 'FAC_1' }) },
      patientProfile: { findUnique: async () => null },
    } as any);

    await assert.rejects(
      () => ehr.finalizeConsultation({ patientId: 'PAT_1' }, { id: 'USR_1' }),
      (err: any) => err?.status === 400 && /Doctor profile/i.test(err.message),
    );

    await assert.rejects(
      () =>
        ehr.finalizeConsultation(
          { patientId: 'MISSING_PAT', doctorId: 'DOC_1', facilityId: 'FAC_1', departmentId: 'DEPT_1' },
          { id: 'USR_1', facilityId: 'FAC_1', doctorProfile: { id: 'DOC_1' } },
        ),
      (err: any) => err?.status === 404,
    );
  });

  it('4. AppointmentService.bookAppointment fails closed when patientId is missing for staff', async () => {
    const appt = new AppointmentService({ patientProfile: { findFirst: async () => null } } as any, {} as any);
    await assert.rejects(
      () =>
        appt.bookAppointment(
          { doctorId: 'DOC_1', appointmentDate: '2026-12-15', startTime: '10:00', endTime: '10:30', reason: 'Checkup' } as any,
          { id: 'REC_1', roleCode: RoleCode.RECEPTIONIST, facilityId: 'FAC_1' },
        ),
      (err: any) => err?.status === 400 && /Patient ID/i.test(err.message),
    );
  });

  it('5. TelemedicineService.saveSoapNotes fails closed when session is missing', async () => {
    const tele = new TelemedicineService({
      telemedicineSession: { findUnique: async () => null },
    } as any);
    await assert.rejects(
      () => tele.saveSoapNotes('NON_EXISTENT_SESSION', { notes: 'test' }, { id: 'DOC_1', roleCode: RoleCode.DOCTOR }),
      (err: any) => err?.status === 404,
    );
  });

  it('6. AuthenticatedRequestContext, Pagination, Outbox & OpenAPI helpers work consistently', async () => {
    const ctx = extractAuthContext({
      user: { id: 'U1', roleCode: 'DOCTOR', facilityId: 'FAC_A', doctorProfile: { id: 'D1' } },
      headers: { 'x-correlation-id': 'corr-123' },
    });
    assert.strictEqual(assertFacilityAccess(ctx, 'FAC_A'), 'FAC_A');
    assert.throws(() => assertFacilityAccess(ctx, 'FAC_B'), (err: any) => err?.status === 403);

    const paged = buildPaginatedResponse(['a', 'b'], 10, 1, 2);
    assert.strictEqual(paged.meta.totalPages, 5);

    const bus = new ClinicalEventBusService();
    const received: any[] = [];
    bus.subscribe((e) => received.push(e));
    const outbox = new TransactionalOutboxService({ $executeRawUnsafe: async () => 1 } as any, bus);
    const evId = await outbox.enqueue({
      aggregateType: 'Appointment',
      aggregateId: 'APT_1',
      eventType: 'appointment.updated',
      facilityId: 'FAC_A',
      payload: { status: 'CONFIRMED' },
    });
    assert.ok(evId);
    assert.strictEqual(received.length, 1);

    const doc = buildOpenApiDocument();
    assert.strictEqual(doc.openapi, '3.0.3');
    assert.ok(doc.paths['/payments/webhooks/razorpay']);
  });
});
