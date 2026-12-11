import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';

import { PatientPortalService } from '../dist/patient-portal/patient-portal.service.js';
import { AttachmentService } from '../dist/attachment/attachment.service.js';
import { ClinicalCopilotService } from '../dist/clinical-copilot/clinical-copilot.service.js';
import { RoleCode } from '@medinexa/types';

// @ts-ignore
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Phase 1 Security Hardening Suite (AUD-001, AUD-002, AUD-003, AUD-005)', () => {
  it('AUD-001: render.yaml sets DEMO_MODE to false in production', () => {
    const renderYamlPath = path.resolve(__dirname, '../../../render.yaml');
    const content = fs.readFileSync(renderYamlPath, 'utf8');
    assert.ok(content.includes('key: NODE_ENV'), 'render.yaml must define NODE_ENV');
    assert.ok(!content.match(/key:\s*DEMO_MODE\s*\r?\n\s*value:\s*"?true"?/), 'render.yaml must NOT enable DEMO_MODE=true in production');
    assert.ok(content.match(/key:\s*DEMO_MODE\s*\r?\n\s*value:\s*"?false"?/), 'render.yaml must explicitly set DEMO_MODE="false"');
  });

  describe('AUD-002: PatientPortalService.resolvePatientId tenant isolation', () => {
    let service: PatientPortalService;

    beforeEach(() => {
      const patients = new Map<string, any>([
        ['PAT_A', { id: 'PAT_A', userId: 'USR_PAT_A', user: { id: 'USR_PAT_A', facilityId: 'FAC_A' } }],
        ['PAT_B', { id: 'PAT_B', userId: 'USR_PAT_B', user: { id: 'USR_PAT_B', facilityId: 'FAC_B' } }],
      ]);
      const prisma: any = {
        patientProfile: {
          findFirst: async ({ where }: any) => {
            if (where?.OR) {
              const idOrUser = where.OR[0]?.id || where.OR[1]?.userId;
              return [...patients.values()].find((p) => p.id === idOrUser || p.userId === idOrUser) || null;
            }
            return [...patients.values()][0] || null;
          },
        },
        user: { findUnique: async () => null },
        appointment: { findFirst: async () => null },
        admission: { findFirst: async () => null },
      };
      service = new PatientPortalService(prisma);
    });

    it('blocks staff from Facility A resolving a patient belonging to Facility B', async () => {
      const staffA = { id: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' };
      await assert.rejects(
        () => service.resolvePatientId(staffA, 'PAT_B'),
        (err: any) => err?.status === 403 && /Cross-facility patient access denied/i.test(err.message),
      );
    });

    it('allows staff from Facility A to resolve a patient belonging to Facility A', async () => {
      const staffA = { id: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' };
      const resolved = await service.resolvePatientId(staffA, 'PAT_A');
      assert.strictEqual(resolved, 'PAT_A');
    });

    it('requires patientId for staff in production even if DEMO_MODE=true', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevDemo = process.env.DEMO_MODE;
      try {
        process.env.NODE_ENV = 'production';
        process.env.DEMO_MODE = 'true';
        const staffA = { id: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' };
        await assert.rejects(
          () => service.resolvePatientId(staffA, undefined),
          (err: any) => err?.status === 400,
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.DEMO_MODE = prevDemo;
      }
    });
  });

  describe('AUD-005: AttachmentService cross-facility & patient ownership isolation', () => {
    it('blocks staff from Facility A uploading attachment to Patient in Facility B', async () => {
      const prisma: any = {
        patientProfile: {
          findUnique: async ({ where }: any) =>
            where.id === 'PAT_B'
              ? { id: 'PAT_B', userId: 'USR_PAT_B', user: { id: 'USR_PAT_B', facilityId: 'FAC_B' } }
              : null,
        },
        appointment: { findFirst: async () => null },
        admission: { findFirst: async () => null },
      };
      let uploaded = false;
      const storageProvider: any = {
        uploadFile: async () => {
          uploaded = true;
          return { storageKey: 'k', publicUrl: 'u', checksum: 'c' };
        },
      };
      const service = new AttachmentService(prisma, storageProvider);

      const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const fakeFile = { originalname: 'scan.png', mimetype: 'image/png', size: pngHeader.length, buffer: pngHeader };
      const staffA = { id: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' };

      await assert.rejects(
        () => service.uploadAttachment(fakeFile, { patientId: 'PAT_B', category: 'LAB_REPORT' } as any, staffA),
        (err: any) => err?.status === 403 && /Cross-facility attachment upload denied/i.test(err.message),
      );
      assert.strictEqual(uploaded, false, 'Storage upload must NOT execute on cross-facility rejection');
    });
  });

  describe('AUD-003: ClinicalCopilotService fail-closed doctor/facility & draft review labeling', () => {
    it('rejects doctor without doctorProfile instead of falling back to findFirst()', async () => {
      const prisma: any = {
        doctorProfile: { findFirst: async () => null },
        patientProfile: { findUnique: async () => ({ id: 'PAT_A', user: { facilityId: 'FAC_A' } }) },
      };
      const auditService: any = { logPhiAccess: async () => {} };
      const service = new ClinicalCopilotService(prisma, auditService);

      await assert.rejects(
        () =>
          service.generateSoapNote(
            { patientId: 'PAT_A', chiefComplaint: 'Fever', symptoms: 'Cough', diagnosis: 'Viral URI' } as any,
            { id: 'USR_NO_DOC', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' },
          ),
        (err: any) => err?.status === 403,
      );
    });

    it('marks generated SOAP draft with explicit physician review required notice', async () => {
      const prisma: any = {
        doctorProfile: { findFirst: async () => ({ id: 'DOC_1' }) },
        patientProfile: { findUnique: async () => ({ id: 'PAT_A', user: { facilityId: 'FAC_A' } }) },
        aiGeneratedSummary: { create: async ({ data }: any) => ({ id: 'SUM_1', ...data }) },
      };
      const auditService: any = { logPhiAccess: async () => {} };
      const service = new ClinicalCopilotService(prisma, auditService);

      const result = await service.generateSoapNote(
        { patientId: 'PAT_A', chiefComplaint: 'Fever', symptoms: 'Cough', diagnosis: 'Viral URI' } as any,
        { id: 'USR_DOC', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A', doctorProfile: { id: 'DOC_1', facilityId: 'FAC_A' } },
      );

      assert.ok(result.generatedContent.includes('REQUIRES ATTENDING PHYSICIAN REVIEW AND SIGN-OFF'));
      assert.strictEqual(result.status, 'DRAFT');
    });
  });
});
