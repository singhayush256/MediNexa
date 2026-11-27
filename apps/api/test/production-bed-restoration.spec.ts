import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';

import { BedService } from '../dist/bed/bed.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { WardService } from '../dist/ward/ward.service.js';
import { RoomService } from '../dist/room/room.service.js';
import { AdmissionService } from '../dist/admission/admission.service.js';
import { SuperAdminService } from '../dist/super-admin/super-admin.service.js';
import { PublicService } from '../dist/public/public.service.js';
import { LocationIqService } from '../dist/location/locationiq.service.js';
import { HospitalTenantGuard } from '../dist/common/guards/hospital-tenant.guard.js';
import { AdmissionStatus, AssignmentStatus, BedStatus, BedType, RoleCode, RoomStatus, RoomType, WardStatus, WardType } from '@medinexa/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Isolated in-memory relational Prisma harness covering:
 * Hospital Onboarding -> Ward/Room/Bed Registration -> Live Inventory -> Admission/Discharge -> Discovery -> Doctor Directory -> Tenant Isolation.
 * Never touches production DB.
 */
function createIsolatedOnboardingDb() {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const organizations = new Map<string, any>([
    ['ORG_1', { id: 'ORG_1', name: 'MediNexa Healthcare Network', code: 'MNX-CORE', type: 'HOSPITAL', isActive: true }],
  ]);
  const roles = new Map<string, any>([
    ['HOSPITAL_ADMIN', { id: 'ROLE_HA', code: 'HOSPITAL_ADMIN', name: 'Hospital Administrator' }],
    ['MEDINEXA_ADMIN', { id: 'ROLE_SA', code: 'MEDINEXA_ADMIN', name: 'Super Admin' }],
  ]);
  const facilities = new Map<string, any>();
  const departments = new Map<string, any>();
  const wards = new Map<string, any>();
  const rooms = new Map<string, any>();
  const beds = new Map<string, any>();
  const hospitalBedStatuses = new Map<string, any>();
  const bedAssignments = new Map<string, any>();
  const bedReservations = new Map<string, any>();
  const admissions = new Map<string, any>();
  const users = new Map<string, any>([
    ['SA_1', { id: 'SA_1', email: 'admin@medinexa.in', role: { code: 'SUPER_ADMIN' }, roleCode: 'SUPER_ADMIN' }],
  ]);
  const patients = new Map<string, any>([
    ['PAT_1', { id: 'PAT_1', userId: 'USR_PAT_1', mrn: 'MRN-1', uhid: 'MNX-2026-00001', user: { firstName: 'Rohan', lastName: 'Sharma' } }],
  ]);
  const doctorProfiles = new Map<string, any>();
  const auditEvents: any[] = [];
  let seqCounter = 1;

  const prisma: any = {
    $transaction: async (fn: any) => fn(prisma),
    organization: {
      findFirst: async () => Array.from(organizations.values())[0] || null,
      create: async ({ data }: any) => {
        const rec = { id: nextId('ORG'), ...data };
        organizations.set(rec.id, rec);
        return rec;
      },
    },
    role: {
      findUnique: async ({ where }: any) => roles.get(where.code) || null,
      create: async ({ data }: any) => {
        roles.set(data.code, { id: nextId('ROLE'), ...data });
        return roles.get(data.code);
      },
    },
    user: {
      count: async () => users.size,
      findUnique: async ({ where }: any) => (where.id ? users.get(where.id) || null : null),
      findFirst: async ({ where }: any) => {
        for (const u of users.values()) {
          if (where?.email && u.email?.toLowerCase() === where.email.toLowerCase()) return u;
          if (where?.staffId?.equals && u.staffId?.toLowerCase() === where.staffId.equals.toLowerCase()) return u;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('USR'), ...data };
        users.set(rec.id, rec);
        return rec;
      },
    },
    employeeProfile: { create: async ({ data }: any) => ({ id: nextId('EMP'), ...data }) },
    staffInvitation: {
      findFirst: async () => null,
      create: async ({ data }: any) => ({ id: nextId('INV'), ...data }),
    },
    auditEvent: {
      create: async ({ data }: any) => {
        auditEvents.push(data);
        return data;
      },
    },
    patientProfile: {
      findUnique: async ({ where }: any) => patients.get(where.id) || null,
    },
    facility: {
      count: async () => facilities.size,
      findMany: async ({ where }: any = {}) => {
        return Array.from(facilities.values())
          .filter((f) => !where?.status || f.status === where.status)
          .map((f) => ({
            ...f,
            beds: Array.from(beds.values()).filter((b) => b.facilityId === f.id && b.isActive),
            bedStatus: hospitalBedStatuses.get(f.id) || null,
          }));
      },
      findUnique: async ({ where }: any) => facilities.get(where.id) || null,
      findFirst: async ({ where }: any) => {
        for (const f of facilities.values()) {
          if (where?.code && f.code === where.code) return f;
          if (where?.OR) {
            for (const c of where.OR) {
              if ((c.id && f.id === c.id) || (c.code && f.code === c.code)) return f;
            }
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('FAC'), createdAt: new Date(), ...data };
        facilities.set(rec.id, rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const f = facilities.get(where.id);
        Object.assign(f, data);
        return f;
      },
    },
    department: {
      findUnique: async ({ where }: any) => {
        if (where.id) return departments.get(where.id) || null;
        if (where.facilityId_code) {
          for (const d of departments.values()) {
            if (d.facilityId === where.facilityId_code.facilityId && d.code === where.facilityId_code.code) return d;
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('DEPT'), ...data };
        departments.set(rec.id, rec);
        return { ...rec, facility: facilities.get(rec.facilityId) };
      },
    },
    ward: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const w = wards.get(where.id);
          return w ? { ...w, facility: facilities.get(w.facilityId), department: departments.get(w.departmentId), rooms: [], _count: { beds: 0 } } : null;
        }
        if (where.facilityId_code) {
          for (const w of wards.values()) {
            if (w.facilityId === where.facilityId_code.facilityId && w.code === where.facilityId_code.code) return w;
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('WARD'), ...data };
        wards.set(rec.id, rec);
        return { ...rec, facility: facilities.get(rec.facilityId), department: departments.get(rec.departmentId) };
      },
    },
    room: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const r = rooms.get(where.id);
          return r ? { ...r, ward: wards.get(r.wardId) } : null;
        }
        if (where.wardId_roomNumber) {
          for (const r of rooms.values()) {
            if (r.wardId === where.wardId_roomNumber.wardId && r.roomNumber === where.wardId_roomNumber.roomNumber) return r;
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('ROOM'), ...data };
        rooms.set(rec.id, rec);
        return { ...rec, ward: wards.get(rec.wardId) };
      },
    },
    bed: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const b = beds.get(where.id);
          if (!b) return null;
          return {
            ...b,
            room: rooms.get(b.roomId),
            ward: wards.get(b.wardId),
            facility: facilities.get(b.facilityId),
            reservations: [],
            assignments: [],
          };
        }
        if (where.roomId_bedNumber) {
          for (const b of beds.values()) {
            if (b.roomId === where.roomId_bedNumber.roomId && b.bedNumber === where.roomId_bedNumber.bedNumber) return b;
          }
        }
        return null;
      },
      findFirst: async ({ where }: any) => {
        for (const b of beds.values()) {
          if (where.id && b.id !== where.id) continue;
          if (where.facilityId && b.facilityId !== where.facilityId) continue;
          if (where.status && b.status !== where.status) continue;
          return { ...b, room: rooms.get(b.roomId), ward: wards.get(b.wardId), facility: facilities.get(b.facilityId) };
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('BED'), ...data };
        beds.set(rec.id, rec);
        return { ...rec, room: rooms.get(rec.roomId), ward: wards.get(rec.wardId), facility: facilities.get(rec.facilityId) };
      },
      count: async ({ where }: any = {}) => {
        let count = 0;
        for (const b of beds.values()) {
          if (where?.facilityId && b.facilityId !== where.facilityId) continue;
          if (where?.isActive !== undefined && b.isActive !== where.isActive) continue;
          if (where?.status && b.status !== where.status) continue;
          if (where?.bedType && b.bedType !== where.bedType) continue;
          count++;
        }
        return count;
      },
      groupBy: async ({ where }: any = {}) => {
        const grouped = new Map<string, { facilityId: string; status: string; count: number }>();
        for (const b of beds.values()) {
          if (where?.facilityId && b.facilityId !== where.facilityId) continue;
          if (where?.isActive !== undefined && b.isActive !== where.isActive) continue;
          const k = `${b.facilityId}::${b.status}`;
          const prev = grouped.get(k) || { facilityId: b.facilityId, status: b.status, count: 0 };
          prev.count++;
          grouped.set(k, prev);
        }
        return Array.from(grouped.values()).map((g) => ({ facilityId: g.facilityId, status: g.status, _count: { _all: g.count } }));
      },
      update: async ({ where, data }: any) => {
        const a = bedAssignments.get(where.id);
        if (a) Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const b of beds.values()) {
          if (where.id && b.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(b.status)) continue;
          if (typeof where.status === 'string' && b.status !== where.status) continue;
          Object.assign(b, data);
          count++;
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const b = beds.get(where.id);
        Object.assign(b, data);
        return b;
      },
    },
    hospitalBedStatus: {
      findMany: async () => Array.from(hospitalBedStatuses.values()).map((s) => ({ ...s, facility: facilities.get(s.facilityId) })),
      findUnique: async ({ where }: any) => {
        const s = hospitalBedStatuses.get(where.facilityId);
        return s ? { ...s, facility: facilities.get(s.facilityId) } : null;
      },
      upsert: async ({ where, create, update }: any) => {
        const existing = hospitalBedStatuses.get(where.facilityId);
        const rec = existing ? { ...existing, ...update } : { id: nextId('HBS'), lastUpdated: new Date(), ...create };
        hospitalBedStatuses.set(where.facilityId, rec);
        return rec;
      },
    },
    bedReservation: {
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
    },
    bedAssignment: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('ASGN'), ...data };
        bedAssignments.set(rec.id, rec);
        return rec;
      },
      findFirst: async ({ where }: any) => {
        for (const a of bedAssignments.values()) {
          if (where.admissionId && a.admissionId !== where.admissionId) continue;
          if (where.bedId && a.bedId !== where.bedId) continue;
          if (where.status && a.status !== where.status) continue;
          return a;
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const a = bedAssignments.get(where.id);
        if (a) Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of bedAssignments.values()) {
          if (where.bedId && a.bedId !== where.bedId) continue;
          if (where.status && a.status !== where.status) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
    },
    bedStatusHistory: { create: async ({ data }: any) => data },
    admission: {
      findFirst: async ({ where }: any) =>
        Array.from(admissions.values()).find(
          (a) =>
            (!where.patientId || a.patientId === where.patientId) &&
            (!where.status?.in || where.status.in.includes(a.status)),
        ) || null,
      create: async ({ data }: any) => {
        const rec = { id: nextId('ADM'), admittedAt: new Date(), ...data };
        admissions.set(rec.id, rec);
        return rec;
      },
      findUnique: async ({ where }: any) => {
        const a = admissions.get(where.id);
        if (!a) return null;
        const activeAsn = Array.from(bedAssignments.values()).find(
          (as) => as.admissionId === a.id && as.status === AssignmentStatus.ACTIVE,
        );
        return {
          ...a,
          patient: patients.get(a.patientId),
          facility: facilities.get(a.facilityId),
          bedAssignments: activeAsn ? [activeAsn] : [],
          currentAssignment: activeAsn ? { ...activeAsn, bed: beds.get(activeAsn.bedId) } : null,
        };
      },
      update: async ({ where, data }: any) => {
        const a = admissions.get(where.id);
        Object.assign(a, data);
        return a;
      },
      update: async ({ where, data }: any) => {
        const a = bedAssignments.get(where.id);
        if (a) Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of admissions.values()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(a.status)) continue;
          if (where.status?.not && a.status === where.status.not) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
      count: async () => admissions.size,
      delete: async ({ where }: any) => admissions.delete(where.id),
    },
    admissionSequence: {
      upsert: async () => ({ lastSeq: seqCounter++ }),
    },
    admissionStatusHistory: {
      create: async ({ data }: any) => data,
      deleteMany: async () => ({ count: 0 }),
    },
    doctorProfile: {
      findMany: async ({ where }: any = {}) => {
        return Array.from(doctorProfiles.values()).filter((d) => {
          if (where?.status && d.status !== where.status) return false;
          if (where?.facility?.status) {
            const fac = facilities.get(d.facilityId);
            if (!fac || fac.status !== where.facility.status) return false;
          }
          return true;
        });
      },
      findUnique: async ({ where }: any) => doctorProfiles.get(where.id) || null,
    },
    $queryRaw: async () => [{ ok: 1 }],
    $queryRawUnsafe: async () => [],
  };

  return { prisma, facilities, wards, rooms, beds, hospitalBedStatuses, doctorProfiles };
}

describe('MediNexa Production Live Bed Restoration & Hospital Onboarding Tests (1-14)', () => {
  it('Tests 1, 2 & 11: Patient Dashboard & Live Beds pages consistently enforce States A-D and forbid 0 substitution', () => {
    const webAppRoot = path.join(__dirname, '..', '..', 'web', 'app');
    const dashboardSrc = fs.readFileSync(path.join(webAppRoot, 'portal', 'page.tsx'), 'utf8');
    const liveBedsSrc = fs.readFileSync(path.join(webAppRoot, 'portal', 'live-beds', 'page.tsx'), 'utf8');
    const adminBedsSrc = fs.readFileSync(path.join(webAppRoot, 'dashboard', 'hospital', 'beds', 'page.tsx'), 'utf8');
    const doctorsSrc = fs.readFileSync(path.join(webAppRoot, 'doctors', 'page.tsx'), 'utf8');

    // State A (UNREGISTERED)
    for (const [name, src] of [
      ['Patient Dashboard', dashboardSrc],
      ['Live Beds page', liveBedsSrc],
    ] as const) {
      assert.strictEqual(src.includes('Hospital bed inventory has not been registered yet.'), true, `${name} must display UNREGISTERED heading`);
      assert.strictEqual(
        src.includes('Network hospitals need to register their actual wards and physical beds before verified bed availability can be displayed.'),
        true,
        `${name} must display UNREGISTERED supporting message`,
      );
      assert.strictEqual(src.includes('Live bed data unavailable'), true, `${name} must display State C failure banner`);
      assert.strictEqual(src.includes('0 Available'), true, `${name} must distinguish verified 0 Available (State B)`);
      assert.strictEqual(src.includes('Retry'), true, `${name} must include a Retry action`);
      assert.strictEqual(src.includes('subscribeTelemetry('), false, `${name} must not overwrite real backend telemetry with mock HOSP_A browser data`);
    }

    // Patient Dashboard must start null (never hardcoded 100/250/76)
    assert.strictEqual(dashboardSrc.includes('useState<LiveBedData | null>(null)'), true);
    assert.strictEqual(dashboardSrc.includes('?? 250'), false);

    // Both pages use the shared fetchLiveBedAvailability loader backed by fetchWithTimeout and never fabricate 20/60 unit totals
    const bedAvailHelperSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'lib', 'bed-availability.ts'), 'utf8');
    assert.strictEqual(dashboardSrc.includes('fetchLiveBedAvailability('), true);
    assert.strictEqual(liveBedsSrc.includes('fetchLiveBedAvailability('), true);
    assert.strictEqual(bedAvailHelperSrc.includes('fetchWithTimeout('), true);
    assert.strictEqual(bedAvailHelperSrc.includes('demo_session_signature'), true);
    assert.strictEqual(liveBedsSrc.includes('selectedHospital.icuBeds || 20'), false);

    // Hospital Admin beds page must not fall back to fake DEMO_BEDS or fac-kp2-01
    assert.strictEqual(adminBedsSrc.includes('DEMO_BEDS'), false);
    assert.strictEqual(adminBedsSrc.includes('fac-kp2-01'), false);

    // Public doctor directory must distinguish error vs empty vs filtered
    assert.strictEqual(doctorsSrc.includes('Doctor directory temporarily unavailable'), true);
    assert.strictEqual(doctorsSrc.includes('No eligible doctors registered yet'), true);
  });

  it('Post-Deployment Regression: HospitalTenantGuard allows public GET /bed-availability/live with stale/demo tokens while keeping protected mutations fail-closed', () => {
    const guard = new HospitalTenantGuard();
    const makeCtx = (req: any, guards: any[] = []): any => ({
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => {
        const fn = () => {};
        Reflect.defineMetadata('__guards__', guards, fn);
        return fn;
      },
      getClass: () => {
        class Dummy {}
        return Dummy;
      },
    });

    // Public read GET /api/v1/bed-availability/live with demo or expired Bearer token MUST succeed
    assert.strictEqual(
      guard.canActivate(
        makeCtx({
          method: 'GET',
          originalUrl: '/api/v1/bed-availability/live',
          headers: { authorization: 'Bearer demo_patient_token_123' },
          query: {},
        }),
      ),
      true,
    );

    // Mutating PATCH /api/v1/bed-availability/FAC_A with invalid token and JwtAuthGuard MUST still fail closed
    assert.throws(
      () =>
        guard.canActivate(
          makeCtx(
            {
              method: 'PATCH',
              originalUrl: '/api/v1/bed-availability/FAC_A',
              headers: { authorization: 'Bearer invalid.jwt.token' },
              params: { facilityId: 'FAC_A' },
              query: {},
            },
            [{ name: 'JwtAuthGuard' }],
          ),
        ),
      /Invalid or expired authentication token/i,
    );
  });

  it('Tests 3, 4, 6, 7, 8, 9, 10 & 14: End-to-End Hospital Onboarding -> Ward/Bed Registration -> Admission/Discharge -> Zero Availability -> Tenant Isolation', async () => {
    const { prisma, wards, beds } = createIsolatedOnboardingDb();
    const superAdmin = new SuperAdminService(prisma);
    const wardService = new WardService(prisma);
    const roomService = new RoomService(prisma, wardService);
    const gateway = new BedGateway();
    const bedService = new BedService(prisma, wardService, gateway);
    const auditService: any = { logPhiAccess: async () => {} };
    const admissionService = new AdmissionService(prisma, wardService, bedService, gateway, auditService);

    // Initially empty DB => State A: UNREGISTERED (same for new & existing users)
    const initialLive: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(initialLive.inventoryRegistered, false);
    assert.strictEqual(initialLive.status, 'UNREGISTERED');
    assert.strictEqual(initialLive.availabilityStatus, 'BED_INVENTORY_NOT_REGISTERED');
    assert.strictEqual(initialLive.totalBeds, 0);
    assert.strictEqual(initialLive.facilities.length, 0);

    // Test 8: Super Admin registers a genuine hospital with ZERO fictional wards/beds
    const saUser = { id: 'SA_1', email: 'admin@medinexa.in', roleCode: 'SUPER_ADMIN' };
    const createdHosp = await superAdmin.createHospital(
      {
        name: 'Apollo Care Lucknow',
        phone: '+91 522 4001000',
        email: 'contact@apollolucknow.example',
        address: 'Gomti Nagar',
        city: 'Lucknow',
        state: 'UP',
        pincode: '226010',
        adminFullName: 'Rajesh Verma',
        adminEmail: 'admin@apollolucknow.example',
        adminMobile: '9876543210',
        departments: ['Cardiology'],
      },
      saUser,
    );
    assert.strictEqual(createdHosp.status, 'ACTIVE');
    assert.strictEqual(wards.size, 0, 'createHospital must NOT silently create fictional wards');
    assert.strictEqual(beds.size, 0, 'createHospital must NOT silently create physical beds');

    const postCreateLive: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(postCreateLive.inventoryRegistered, false, 'Hospital with 0 physical beds must still report inventoryRegistered=false');
    assert.strictEqual(postCreateLive.status, 'UNREGISTERED');

    // Create Department & Ward & Room & Physical Beds as Hospital Admin
    const hospitalAdmin = { id: createdHosp.admin.id, roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: createdHosp.facilityId, organizationId: 'ORG_1' };
    const dept = await prisma.department.create({ data: { facilityId: createdHosp.facilityId, name: 'Critical Care', code: 'CCU', status: 'ACTIVE' } });
    const ward = await wardService.createWard(
      { facilityId: createdHosp.facilityId, departmentId: dept.id, name: 'ICU Ward 1', code: 'ICU-01', wardType: WardType.ICU },
      hospitalAdmin,
    );
    const room = await roomService.createRoom({ wardId: ward.id, roomNumber: 'R-101', roomType: RoomType.ICU, capacity: 2 }, hospitalAdmin);
    const bed1 = await bedService.createBed({ roomId: room.id, bedNumber: 'ICU-101', bedType: BedType.ICU, status: BedStatus.AVAILABLE }, hospitalAdmin);

    // Test 9 & 4: Inventory now registered (1 Bed, 1 Available)
    const afterReg: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterReg.inventoryRegistered, true);
    assert.strictEqual(afterReg.totalBeds, 1);
    assert.strictEqual(afterReg.availableBeds, 1);
    assert.strictEqual(afterReg.status !== 'UNREGISTERED', true);

    // Test 6 & 7: New and existing callers receive identical real inventory
    const userViewA: any = await bedService.getLiveBedAvailability(createdHosp.facilityId);
    const userViewB: any = await bedService.getLiveBedAvailability(createdHosp.facilityId);
    assert.deepStrictEqual(
      { total: userViewA.totalBeds, avail: userViewA.availableBeds, occ: userViewA.occupiedBeds },
      { total: userViewB.totalBeds, avail: userViewB.availableBeds, occ: userViewB.occupiedBeds },
    );

    // Test 3 & 10: Admit patient to bed1 => Genuine ZERO availability (availableBeds = 0, totalBeds = 1, inventoryRegistered = true, status = FULL)
    const adm = await admissionService.createAdmission(
      { patientId: 'PAT_1', facilityId: createdHosp.facilityId, departmentId: dept.id, wardId: ward.id, bedId: bed1.id, reason: 'STEMI observation' } as any,
      hospitalAdmin,
    );
    const atZero: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(atZero.inventoryRegistered, true, 'Registered inventory at 0 available must remain registered');
    assert.strictEqual(atZero.totalBeds, 1);
    assert.strictEqual(atZero.occupiedBeds, 1);
    assert.strictEqual(atZero.availableBeds, 0);
    assert.strictEqual(atZero.status, 'FULL');

    // Discharge => CLEANING (still 0 available) => Clean => AVAILABLE (1 available)
    await admissionService.dischargeAdmission(adm.id, { notes: 'Discharged home' }, hospitalAdmin);
    const afterDischarge: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterDischarge.availableBeds, 0);
    assert.strictEqual(afterDischarge.cleaningBeds, 1);

    await bedService.cleanBed(bed1.id, { notes: 'Sanitized' }, hospitalAdmin);
    const afterClean: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterClean.availableBeds, 1);
    assert.strictEqual(afterClean.cleaningBeds, 0);

    // Test 14: Cross-hospital tenant isolation (Hospital B Admin blocked from Hospital A bed/ward)
    const otherAdmin = { id: 'HA_OTHER', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_OTHER', organizationId: 'ORG_1' };
    await assert.rejects(
      () => bedService.createBed({ roomId: room.id, bedNumber: 'ICU-999', bedType: BedType.ICU }, otherAdmin),
      /another hospital facility/i,
    );
  });

  it('Tests 12 & 13: External LocationIQ discovery works with 0 network hospitals & Doctor Directory filters only ACTIVE facility doctors', async () => {
    const { prisma, doctorProfiles } = createIsolatedOnboardingDb();

    // Seed one PENDING hospital + ACTIVE doctor (must NOT appear publicly) and mock external LocationIQ fetch
    const pendingFac = await prisma.facility.create({ data: { name: 'Pending Hospital', code: 'PEND-1', status: 'PENDING_VERIFICATION' } });
    doctorProfiles.set('DOC_PEND', {
      id: 'DOC_PEND',
      userId: 'USR_D1',
      facilityId: pendingFac.id,
      departmentId: 'D1',
      specialtyId: 'S1',
      licenseNumber: 'LIC-1',
      status: 'ACTIVE',
      user: { firstName: 'Asha', lastName: 'Rao' },
      facility: pendingFac,
      department: { id: 'D1', name: 'Cardiology', code: 'CARD' },
      specialty: { id: 'S1', name: 'Cardiology', code: 'CARD' },
    });

    const publicService = new PublicService(prisma, {} as any, {} as any);
    const doctors = await publicService.getPublicDoctors({});
    assert.strictEqual(doctors.length, 0, 'Test 13: Doctors under non-ACTIVE facilities must not appear in public directory');

    // Test 12: External hospital discovery when 0 network hospitals exist
    const prevKey = process.env.LOCATIONIQ_API_KEY;
    const prevFetch = globalThis.fetch;
    process.env.LOCATIONIQ_API_KEY = 'test-key';
    globalThis.fetch = (async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          {
            place_id: 'ext-1',
            name: 'City Care External Hospital',
            type: 'hospital',
            class: 'amenity',
            lat: '28.6200',
            lon: '77.2100',
            display_name: 'City Care External Hospital, New Delhi',
          },
        ]),
    })) as any;

    try {
      const locationSvc = new LocationIqService(prisma);
      const discovery = await locationSvc.findMergedNearbyHospitals({ latitude: 28.6139, longitude: 77.209, radiusKm: 10 });
      assert.strictEqual(discovery.networkCount, 0);
      assert.strictEqual(discovery.externalCount >= 1, true);
      assert.strictEqual(discovery.hospitals[0].isNetworkHospital, false);
      assert.strictEqual(discovery.hospitals[0].availabilityStatus, 'LIVE_BED_DATA_NOT_CONNECTED');
    } finally {
      process.env.LOCATIONIQ_API_KEY = prevKey;
      globalThis.fetch = prevFetch;
    }
  });
});
