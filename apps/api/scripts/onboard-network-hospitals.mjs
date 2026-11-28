import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, BedStatus, BedType, RoomStatus, RoomType, WardStatus, WardType } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

function buildBeds(available, occupied, reserved = 0, cleaning = 0) {
  return [
    ...Array(available).fill(BedStatus.AVAILABLE),
    ...Array(occupied).fill(BedStatus.OCCUPIED),
    ...Array(reserved).fill(BedStatus.RESERVED),
    ...Array(cleaning).fill(BedStatus.CLEANING),
  ];
}

const HOSPITALS = [
  {
    code: 'MNX-KP2',
    name: 'MediNexa Super Specialty Hospital',
    address: 'Plot 14, Knowledge Park II',
    city: 'Greater Noida',
    state: 'Uttar Pradesh',
    postalCode: '201306',
    latitude: 28.4744,
    longitude: 77.504,
    phone: '+91-120-4001100',
    email: 'kp2@medinexa.in',
    // 60 total beds, 38 available
    beds: {
      ICU: buildBeds(8, 4, 1, 1),
      GENERAL: buildBeds(22, 10, 1, 1),
      EMERGENCY: buildBeds(8, 3, 0, 1),
    },
  },
  {
    code: 'MNX-N62',
    name: 'MediNexa Heart & Vascular Institute',
    address: 'B-28, Institutional Area, Sector 62',
    city: 'Noida',
    state: 'Uttar Pradesh',
    postalCode: '201309',
    latitude: 28.6279,
    longitude: 77.3649,
    phone: '+91-120-4002200',
    email: 'noida62@medinexa.in',
    // 56 total beds, 24 available
    beds: {
      ICU: buildBeds(6, 8, 1, 1),
      GENERAL: buildBeds(14, 14, 1, 1),
      EMERGENCY: buildBeds(4, 5, 0, 1),
    },
  },
  {
    code: 'MNX-N18',
    name: 'MediNexa City Trauma & Multispecialty Center',
    address: 'A-12, Sector 18',
    city: 'Noida',
    state: 'Uttar Pradesh',
    postalCode: '201301',
    latitude: 28.5708,
    longitude: 77.3261,
    phone: '+91-120-4003300',
    email: 'noida18@medinexa.in',
    // 54 total beds, 15 available
    beds: {
      ICU: buildBeds(2, 8, 1, 1),
      GENERAL: buildBeds(9, 18, 1, 2),
      EMERGENCY: buildBeds(4, 7, 0, 1),
    },
  },
  {
    code: 'MNX-IND',
    name: 'MediNexa Maternal & Child Care Hospital',
    address: 'Plot 7, Vaibhav Khand, Indirapuram',
    city: 'Ghaziabad',
    state: 'Uttar Pradesh',
    postalCode: '201014',
    latitude: 28.6415,
    longitude: 77.3714,
    phone: '+91-120-4004400',
    email: 'indirapuram@medinexa.in',
    // 52 total beds, 41 available
    beds: {
      ICU: buildBeds(8, 2, 0, 0),
      GENERAL: buildBeds(27, 6, 0, 1),
      EMERGENCY: buildBeds(6, 2, 0, 0),
    },
  },
  {
    code: 'MNX-DEL',
    name: 'MediNexa Metro Apex Care Hospital',
    address: '19, Barakhamba Road, Connaught Place',
    city: 'New Delhi',
    state: 'Delhi',
    postalCode: '110001',
    latitude: 28.6289,
    longitude: 77.2244,
    phone: '+91-11-4005500',
    email: 'delhi@medinexa.in',
    // 50 total beds, 9 available
    beds: {
      ICU: buildBeds(1, 9, 1, 1),
      GENERAL: buildBeds(6, 19, 1, 2),
      EMERGENCY: buildBeds(2, 7, 0, 1),
    },
  },
];

async function main() {
  console.log('[Onboarding] Onboarding started (Synthetic Demo Hospital Fixtures)');

  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SYNTHETIC_DEMO_BEDS !== 'true') {
    console.warn(
      '[Onboarding] Refusing to insert synthetic demo hospitals in production. Set ALLOW_SYNTHETIC_DEMO_BEDS=true only in an isolated demo environment.',
    );
    await prisma.$disconnect();
    return;
  }

  const existingHospitals = await prisma.facility.count();
  const eligibleHospitals = await prisma.facility.count({ where: { status: 'ACTIVE' } });
  const existingWards = await prisma.ward.count({ where: { status: WardStatus.ACTIVE } });
  const existingActiveBeds = await prisma.bed.count({ where: { isActive: true } });

  console.log(`[Onboarding] Existing hospitals found: ${existingHospitals}`);
  console.log(`[Onboarding] Eligible hospital records found: ${eligibleHospitals}`);
  console.log(`[Onboarding] Wards verified: ${existingWards}`);
  console.log(`[Onboarding] Physical beds verified: ${existingActiveBeds}`);

  if (existingActiveBeds > 0) {
    console.log(`[Onboarding] Network inventory already present (${existingActiveBeds} active beds). Skipping duplicate seeding.`);
    console.log('[Onboarding] Onboarding completed');
    await prisma.$disconnect();
    return;
  }

  let org = await prisma.organization.findFirst({ where: { code: 'MNX-NET' } });
  if (!org) {
    org = await prisma.organization.findFirst();
  }
  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: 'MediNexa Healthcare Network',
        code: 'MNX-NET',
        type: 'HOSPITAL',
        isActive: true,
      },
    });
  }

  for (const h of HOSPITALS) {
    let facility = await prisma.facility.findUnique({ where: { code: h.code } });
    if (!facility) {
      facility = await prisma.facility.create({
        data: {
          organizationId: org.id,
          name: h.name,
          code: h.code,
          address: h.address,
          city: h.city,
          state: h.state,
          postalCode: h.postalCode,
          latitude: h.latitude,
          longitude: h.longitude,
          facilityType: 'MULTI_SPECIALTY',
          phone: h.phone,
          email: h.email,
          status: 'ACTIVE',
          servicesOffered: ['ICU', 'General Ward', 'Emergency & Trauma', 'Cardiology'],
        },
      });
    } else if (facility.status !== 'ACTIVE') {
      facility = await prisma.facility.update({
        where: { id: facility.id },
        data: { status: 'ACTIVE' },
      });
    }

    const dept = await prisma.department.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: 'INPATIENT' } },
      update: {},
      create: { facilityId: facility.id, name: 'Inpatient & Critical Care', code: 'INPATIENT', status: 'ACTIVE' },
    });

    const wardConfigs = [
      { key: 'ICU', code: 'WARD-ICU', name: 'Intensive Care Unit (ICU)', wardType: WardType.ICU, roomType: RoomType.ICU, bedType: BedType.ICU, prefix: 'ICU' },
      { key: 'GENERAL', code: 'WARD-GEN', name: 'General Ward', wardType: WardType.GENERAL, roomType: RoomType.GENERAL, bedType: BedType.GENERAL, prefix: 'GEN' },
      { key: 'EMERGENCY', code: 'WARD-EMG', name: 'Emergency & Trauma', wardType: WardType.EMERGENCY, roomType: RoomType.GENERAL, bedType: BedType.EMERGENCY, prefix: 'EMG' },
    ];

    for (const wc of wardConfigs) {
      const statuses = h.beds[wc.key];
      const ward = await prisma.ward.upsert({
        where: { facilityId_code: { facilityId: facility.id, code: wc.code } },
        update: {},
        create: {
          facilityId: facility.id,
          departmentId: dept.id,
          name: wc.name,
          code: wc.code,
          wardType: wc.wardType,
          floor: '1st Floor',
          status: WardStatus.ACTIVE,
        },
      });

      const room = await prisma.room.upsert({
        where: { wardId_roomNumber: { wardId: ward.id, roomNumber: `${wc.prefix}-101` } },
        update: { capacity: statuses.length },
        create: {
          wardId: ward.id,
          roomNumber: `${wc.prefix}-101`,
          roomType: wc.roomType,
          floor: '1st Floor',
          capacity: statuses.length,
          status: RoomStatus.ACTIVE,
        },
      });

      for (let i = 0; i < statuses.length; i++) {
        const bedNumber = `${wc.prefix}-${String(i + 1).padStart(2, '0')}`;
        await prisma.bed.upsert({
          where: { roomId_bedNumber: { roomId: room.id, bedNumber } },
          update: {},
          create: {
            facilityId: facility.id,
            wardId: ward.id,
            roomId: room.id,
            bedNumber,
            bedType: wc.bedType,
            status: statuses[i],
            isActive: true,
          },
        });
      }
    }

    const [totalBeds, availableBeds, occupiedBeds, icuBeds, icuAvailable, generalBeds, generalAvailable, emergencyBeds, emergencyAvailable] =
      await Promise.all([
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, status: BedStatus.AVAILABLE } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, status: BedStatus.OCCUPIED } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.ICU } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.ICU, status: BedStatus.AVAILABLE } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.GENERAL } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.GENERAL, status: BedStatus.AVAILABLE } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.EMERGENCY } }),
        prisma.bed.count({ where: { facilityId: facility.id, isActive: true, bedType: BedType.EMERGENCY, status: BedStatus.AVAILABLE } }),
      ]);

    const status = totalBeds === 0 ? 'UNREGISTERED' : availableBeds === 0 ? 'FULL' : availableBeds <= 20 ? 'LIMITED' : 'AVAILABLE';

    await prisma.hospitalBedStatus.upsert({
      where: { facilityId: facility.id },
      update: {
        hospitalName: h.name,
        totalBeds,
        availableBeds,
        occupiedBeds,
        icuBeds,
        icuAvailable,
        generalBeds,
        generalAvailable,
        emergencyBeds,
        emergencyAvailable,
        status,
        lastUpdated: new Date(),
      },
      create: {
        facilityId: facility.id,
        hospitalName: h.name,
        totalBeds,
        availableBeds,
        occupiedBeds,
        icuBeds,
        icuAvailable,
        generalBeds,
        generalAvailable,
        emergencyBeds,
        emergencyAvailable,
        status,
        lastUpdated: new Date(),
      },
    });

    console.log(`[Onboarding] Processed ${h.code} (${h.name}): ${availableBeds} available / ${totalBeds} total`);
  }

  const [finalHospitals, finalWards, finalBeds] = await Promise.all([
    prisma.facility.count({ where: { status: 'ACTIVE' } }),
    prisma.ward.count({ where: { status: WardStatus.ACTIVE } }),
    prisma.bed.count({ where: { isActive: true } }),
  ]);
  console.log(`[Onboarding] Eligible hospital records found: ${finalHospitals}`);
  console.log(`[Onboarding] Wards verified: ${finalWards}`);
  console.log(`[Onboarding] Physical beds verified: ${finalBeds}`);
  console.log('[Onboarding] Onboarding completed');

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('[Onboarding] Onboarding failed:', err?.message || err);
  await prisma.$disconnect();
  process.exit(1);
});
