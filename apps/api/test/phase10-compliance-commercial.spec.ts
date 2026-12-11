import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { PatientPortalService } from '../dist/patient-portal/patient-portal.service.js';
import { PublicService } from '../dist/public/public.service.js';
import typesPkg from '@medinexa/types';

const { RoleCode } = typesPkg;

describe('Phase 10: Indian Healthcare SaaS Compliance & Commercial Operations', () => {
  it('1. Supports patient DataSubjectRequest (ACCESS_EXPORT/CORRECTION) and DPDP Grievance logging', async () => {
    const dsrs: any[] = [];
    const audits: any[] = [];
    const prisma: any = {
      patientProfile: {
        findUnique: async () => ({ id: 'PAT_1', userId: 'PAT_USER_1' }),
        findFirst: async () => ({ id: 'PAT_1', userId: 'PAT_USER_1' }),
      },
      dataSubjectRequest: {
        create: async ({ data }: any) => {
          const row = { id: `DSR_${dsrs.length + 1}`, createdAt: new Date(), ...data };
          dsrs.push(row);
          return row;
        },
        findMany: async ({ where }: any) => dsrs.filter((d) => d.patientId === where.patientId),
      },
      auditEvent: {
        create: async ({ data }: any) => {
          audits.push(data);
          return data;
        },
      },
    };

    const svc = new PatientPortalService(prisma);
    const patientUser = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT, facilityId: 'FAC_1' };

    await assert.rejects(
      () => svc.submitDataSubjectRequest({ requestType: 'INVALID' as any }, patientUser),
      /Invalid requestType/,
    );

    const created = await svc.submitDataSubjectRequest(
      { requestType: 'ACCESS_EXPORT', details: 'Requesting full EHR export' },
      patientUser,
    );
    assert.strictEqual(created.status, 'SUBMITTED');
    assert.strictEqual(created.requestType, 'ACCESS_EXPORT');

    const list = await svc.getDataSubjectRequests(patientUser);
    assert.strictEqual(list.length, 1);

    const grv = await svc.submitGrievance(
      { subject: 'Correction follow-up', description: 'Please update demographic phone number.' },
      patientUser,
    );
    assert.strictEqual(grv.success, true);
    assert.ok(grv.referenceId.startsWith('GRV-'));
    assert.strictEqual(audits[1].action, 'DPDP_GRIEVANCE_SUBMITTED');
  });

  it('2. Restricts commercial demo enquiry listing to platform administrators (MEDINEXA_ADMIN)', async () => {
    const events = [
      {
        resource: 'LEAD-1001',
        createdAt: new Date(),
        details: JSON.stringify({ organizationName: 'Apex Clinic', facilityType: 'CLINIC', consentAccepted: true }),
      },
    ];
    const prisma: any = {
      auditEvent: {
        findMany: async () => events,
      },
    };
    const publicSvc = new PublicService(prisma, {} as any, {} as any);

    await assert.rejects(
      () => publicSvc.getDemoEnquiries({ id: 'DOC_1', roleCode: RoleCode.DOCTOR }),
      /Only platform administrators/,
    );

    const leads = await publicSvc.getDemoEnquiries({ id: 'SA_1', roleCode: RoleCode.MEDINEXA_ADMIN });
    assert.strictEqual(leads.length, 1);
    assert.strictEqual(leads[0].organizationName, 'Apex Clinic');
    assert.strictEqual(leads[0].consentAccepted, true);
  });
});
