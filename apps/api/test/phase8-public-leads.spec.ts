import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { PublicService } from '../dist/public/public.service.js';

describe('Phase 8: Public Website Demo Enquiry & Spam Protection', () => {
  it('blocks honeypot spam, blocks missing consent, and records valid demo enquiry lead', async () => {
    const auditEvents: any[] = [];
    const prisma: any = {
      auditEvent: {
        create: async ({ data }: any) => {
          auditEvents.push(data);
          return data;
        },
      },
    };
    const svc = new PublicService(prisma, {} as any, {} as any);

    await assert.rejects(
      () =>
        svc.submitDemoEnquiry({
          fullName: 'Bot User',
          workEmail: 'bot@example.com',
          organizationName: 'Spam Org',
          consentAccepted: true,
          website: 'https://spam.example',
        }),
      /spam protection/,
    );

    await assert.rejects(
      () =>
        svc.submitDemoEnquiry({
          fullName: 'Dr. Kavita Rao',
          workEmail: 'kavita@clinic.example',
          organizationName: 'Care Clinic',
          consentAccepted: false,
        }),
      /consent is required/,
    );

    const res = await svc.submitDemoEnquiry({
      fullName: 'Dr. Kavita Rao',
      workEmail: 'kavita@clinic.example',
      organizationName: 'Care Clinic',
      facilityType: 'CLINIC',
      consentAccepted: true,
    });

    assert.strictEqual(res.success, true);
    assert.ok(res.referenceId.startsWith('LEAD-'));
    assert.strictEqual(auditEvents[0].action, 'DEMO_ENQUIRY_SUBMITTED');
  });
});
