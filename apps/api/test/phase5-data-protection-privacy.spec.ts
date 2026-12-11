import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { AttachmentService } from '../dist/attachment/attachment.service.js';
import { AbdmService } from '../dist/abdm/abdm.service.js';
import typesPkg from '@medinexa/types';

const { RoleCode } = typesPkg;

function createIsolatedStorageHarness() {
  const storedObjects = new Map<string, Buffer>();
  const deletedKeys: string[] = [];
  const attachments = new Map<string, any>();
  const audits: any[] = [];
  const auditEvents: any[] = [];
  let seq = 1;

  const storageProvider: any = {
    uploadFile: async (buffer: Buffer, fileName: string) => {
      const storageKey = `priv/FAC_1/PAT_1/${Date.now()}_${fileName}`;
      storedObjects.set(storageKey, buffer);
      return { storageKey, publicUrl: 'https://should-not-be-stored.local/x', checksum: 'sha256_mock' };
    },
    getFileBuffer: async (key: string) => storedObjects.get(key) || Buffer.from(''),
    deleteFile: async (key: string) => {
      deletedKeys.push(key);
      storedObjects.delete(key);
    },
    getSignedDownloadUrl: async (key: string, ttl: number) => `https://signed.example/${encodeURIComponent(key)}?ttl=${ttl}`,
  };

  let failNextDbCreate = false;
  const prisma: any = {
    patientProfile: {
      findUnique: async ({ where }: any) => {
        if (where.id === 'PAT_1' || where.userId === 'PAT_USER_1') {
          return { id: 'PAT_1', userId: 'PAT_USER_1', user: { id: 'PAT_USER_1', facilityId: 'FAC_1', firstName: 'Riya', lastName: 'Sen' } };
        }
        return null;
      },
    },
    clinicalEncounter: {
      findUnique: async ({ where }: any) => {
        if (where.id === 'ENC_PAT_1') return { id: 'ENC_PAT_1', patientId: 'PAT_1', facilityId: 'FAC_1' };
        if (where.id === 'ENC_OTHER') return { id: 'ENC_OTHER', patientId: 'PAT_2', facilityId: 'FAC_2' };
        return null;
      },
    },
    admission: {
      findUnique: async ({ where }: any) => {
        if (where.id === 'ADM_PAT_1') return { id: 'ADM_PAT_1', patientId: 'PAT_1', facilityId: 'FAC_1' };
        if (where.id === 'ADM_OTHER') return { id: 'ADM_OTHER', patientId: 'PAT_2', facilityId: 'FAC_2' };
        return null;
      },
    },
    fileAttachment: {
      create: async ({ data }: any) => {
        if (failNextDbCreate) {
          failNextDbCreate = false;
          throw new Error('Simulated DB write failure');
        }
        const row = { id: `ATT_${seq++}`, ...data };
        attachments.set(row.id, row);
        return row;
      },
      findUnique: async ({ where }: any) => attachments.get(where.id) || null,
      update: async ({ where, data }: any) => {
        const existing = attachments.get(where.id);
        const next = { ...existing, ...data };
        attachments.set(where.id, next);
        return next;
      },
      delete: async ({ where }: any) => {
        attachments.delete(where.id);
        return { id: where.id };
      },
    },
    attachmentAudit: {
      create: async ({ data }: any) => {
        audits.push(data);
        return data;
      },
    },
    auditEvent: {
      create: async ({ data }: any) => {
        auditEvents.push(data);
        return data;
      },
    },
  };

  return {
    prisma,
    storageProvider,
    storedObjects,
    deletedKeys,
    attachments,
    audits,
    auditEvents,
    triggerDbFailureOnce: () => {
      failNextDbCreate = true;
    },
  };
}

describe('Phase 5: Healthcare Data Protection, Medical Record Integrity & Private Storage', () => {
  it('1. Blocks unauthorized encounter/admission links and cleans up orphan storage objects on DB failure', async () => {
    const h = createIsolatedStorageHarness();
    const svc = new AttachmentService(h.prisma, h.storageProvider);
    const doctor = { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' };
    const validPdf = {
      originalname: 'lab_report.pdf',
      mimetype: 'application/pdf',
      size: 1024,
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'),
    };

    // Unauthorized encounter belonging to PAT_2 / FAC_2
    await assert.rejects(
      () => svc.uploadAttachment(validPdf, { patientId: 'PAT_1', encounterId: 'ENC_OTHER' } as any, doctor),
      /Encounter does not belong/,
    );

    // Unauthorized admission belonging to PAT_2 / FAC_2
    await assert.rejects(
      () => svc.uploadAttachment(validPdf, { patientId: 'PAT_1', admissionId: 'ADM_OTHER' } as any, doctor),
      /Admission does not belong/,
    );

    // Orphan cleanup if DB write fails after storage upload
    h.triggerDbFailureOnce();
    await assert.rejects(
      () => svc.uploadAttachment(validPdf, { patientId: 'PAT_1', encounterId: 'ENC_PAT_1' } as any, doctor),
      /Simulated DB write failure/,
    );
    assert.strictEqual(h.deletedKeys.length, 1);
    assert.strictEqual(h.storedObjects.size, 0);
  });

  it('2. Enforces QUARANTINED -> CLEAN download gate, caps signed URL TTL, blocks legal-hold deletion, and audits break-glass access', async () => {
    const prevScannerUrl = process.env.MALWARE_SCANNER_URL;
    const prevClam = process.env.CLAMAV_HOST;
    const prevReq = process.env.REQUIRE_MALWARE_SCAN;
    delete process.env.MALWARE_SCANNER_URL;
    delete process.env.CLAMAV_HOST;
    delete process.env.REQUIRE_MALWARE_SCAN;

    try {
      const h = createIsolatedStorageHarness();
      const svc = new AttachmentService(h.prisma, h.storageProvider);
      const doctor = { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' };
      const admin = { id: 'ADM_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' };

      const validPdf = {
        originalname: 'discharge_summary.pdf',
        mimetype: 'application/pdf',
        size: 1024,
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'),
      };

      // Without AV scanner, upload succeeds into QUARANTINED state with publicUrl=null
      const uploaded = await svc.uploadAttachment(
        validPdf,
        { patientId: 'PAT_1', encounterId: 'ENC_PAT_1' } as any,
        doctor,
      );
      assert.strictEqual(uploaded.scanStatus, 'QUARANTINED');
      assert.strictEqual(uploaded.publicUrl, null);

      // Ordinary download and signed URL blocked while QUARANTINED
      await assert.rejects(() => svc.getFileStream(uploaded.id, doctor), /quarantine state/);
      await assert.rejects(() => svc.getSignedDownloadUrl(uploaded.id, doctor, 3600), /quarantine state/);

      // Mark CLEAN (simulating completed AV scan) -> download & bounded signed URL (<= 900s) allowed
      h.attachments.get(uploaded.id).scanStatus = 'CLEAN';
      const signed = await svc.getSignedDownloadUrl(uploaded.id, doctor, 7200);
      assert.strictEqual(signed.expiresInSeconds, 900);

      const stream = await svc.getFileStream(uploaded.id, doctor);
      assert.strictEqual(stream.mimeType, 'application/pdf');

      // Break-glass access requires clinical justification >= 10 chars and writes AuditEvent
      await assert.rejects(() => svc.breakGlassAccess(uploaded.id, 'short', doctor), /min 10 characters/);
      const bg = await svc.breakGlassAccess(uploaded.id, 'Emergency ICU intubation review needed', doctor);
      assert.strictEqual(bg.breakGlassAudited, true);
      assert.strictEqual(h.auditEvents[0].action, 'BREAK_GLASS_PHI_ACCESS');

      // Legal hold blocks deletion
      await svc.setLegalHold(uploaded.id, true, 'Medicolegal review case #42', admin);
      await assert.rejects(() => svc.deleteAttachment(uploaded.id, admin), /active legal hold/);

      // Release legal hold -> deletion succeeds
      await svc.setLegalHold(uploaded.id, false, 'Review closed', admin);
      const delRes = await svc.deleteAttachment(uploaded.id, admin);
      assert.strictEqual(delRes.success, true);
    } finally {
      if (prevScannerUrl !== undefined) process.env.MALWARE_SCANNER_URL = prevScannerUrl;
      if (prevClam !== undefined) process.env.CLAMAV_HOST = prevClam;
      if (prevReq !== undefined) process.env.REQUIRE_MALWARE_SCAN = prevReq;
    }
  });

  it('3. Redacts raw 14-digit ABHA numbers and patient names from standard logs and audit details', async () => {
    const auditLogs: any[] = [];
    const prisma: any = {
      patientProfile: {
        findUnique: async () => ({
          id: 'PAT_1',
          userId: 'PAT_USER_1',
          user: { id: 'PAT_USER_1', firstName: 'Riya', lastName: 'Sen' },
        }),
      },
      abhaProfile: {
        upsert: async ({ create }: any) => ({ id: 'ABHA_1', ...create }),
      },
      abdmAuditLog: {
        create: async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        },
      },
    };

    const abdm = new AbdmService(prisma);
    await abdm.linkAbha(
      { patientId: 'PAT_1', abhaNumber: '91123456789012', abhaAddress: 'riya.sen', otp: '123456' } as any,
      { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT, facilityId: 'FAC_1' },
    );

    assert.strictEqual(auditLogs.length, 1);
    assert.strictEqual(auditLogs[0].details.includes('91123456789012'), false);
    assert.strictEqual(auditLogs[0].details.includes('Riya'), false);
    assert.strictEqual(auditLogs[0].details.includes('9012'), true);
  });
});
