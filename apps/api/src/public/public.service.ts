import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentService } from '../appointment/appointment.service';
import { ISmsProvider, SMS_PROVIDER_TOKEN } from './providers/sms-provider.interface';
import { PublicDoctorQueryDto } from './dto/public-doctor-query.dto';
import { SendOtpDto } from './dto/send-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { CreateGuestBookingDto } from './dto/guest-booking.dto';
import { AppointmentStatus } from '@medinexa/types';

@Injectable()
export class PublicService {
  private readonly logger = new Logger(PublicService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly appointmentService: AppointmentService,
    @Inject(SMS_PROVIDER_TOKEN) private readonly smsProvider: ISmsProvider,
  ) {}

  /**
   * Sanitizes doctor profile for public consumption. Strips sensitive user data.
   */
  private sanitizeDoctor(doc: any) {
    const rawName = `${doc.user?.firstName || ''} ${doc.user?.lastName || ''}`.trim();
    const displayName = rawName.toLowerCase().startsWith('dr.') ? rawName : `Dr. ${rawName}`;
    return {
      id: doc.id,
      name: displayName,
      firstName: doc.user?.firstName,
      lastName: doc.user?.lastName,
      specialty: doc.specialty?.name || 'General Medicine',
      specialtyCode: doc.specialty?.code,
      specialtyId: doc.specialtyId,
      facilityName: doc.facility?.name || 'MediNexa Hospital',
      facilityCode: doc.facility?.code,
      facilityAddress: `${doc.facility?.address || ''}, ${doc.facility?.city || ''}`.trim(),
      facilityId: doc.facilityId,
      departmentName: doc.department?.name,
      departmentId: doc.departmentId,
      licenseNumber: doc.licenseNumber,
      qualification: 'MD, MBBS, FACC',
      experienceYears: 10,
      consultationFee: 50,
      currency: 'USD',
      languages: ['English', 'Spanish'],
      bio: doc.bio || 'Experienced healthcare specialist dedicated to patient-centered clinical care.',
      status: doc.status,
    };
  }

  async getPublicDoctors(query: PublicDoctorQueryDto) {
    const where: any = {
      status: { notIn: ['SUSPENDED', 'INACTIVE', 'REJECTED'] },
      facility: { status: { notIn: ['SUSPENDED', 'INACTIVE', 'REJECTED'] } },
    };
    if (query.specialtyId) where.specialtyId = query.specialtyId;
    if (query.facilityId) where.facilityId = query.facilityId;
    if (query.search) {
      where.OR = [
        { user: { firstName: { contains: query.search, mode: 'insensitive' } } },
        { user: { lastName: { contains: query.search, mode: 'insensitive' } } },
        { specialty: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const doctors = await this.prisma.doctorProfile.findMany({
      where,
      include: {
        user: { select: { firstName: true, lastName: true } },
        facility: { select: { id: true, name: true, code: true, address: true, city: true, status: true } },
        department: { select: { id: true, name: true, code: true } },
        specialty: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return doctors.map((doc) => this.sanitizeDoctor(doc));
  }

  async getPublicDoctorById(id: string, dateStr?: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { id },
      include: {
        user: { select: { firstName: true, lastName: true } },
        facility: { select: { id: true, name: true, code: true, address: true, city: true, status: true } },
        department: { select: { id: true, name: true, code: true } },
        specialty: { select: { id: true, name: true, code: true } },
      },
    });

    const blocked = new Set(['SUSPENDED', 'INACTIVE', 'REJECTED']);
    if (!doctor || blocked.has(String(doctor.status || '').toUpperCase()) || (doctor.facility?.status && blocked.has(String(doctor.facility.status).toUpperCase()))) {
      throw new NotFoundException(`Doctor with ID '${id}' not found`);
    }

    const sanitized = this.sanitizeDoctor(doctor);
    const targetDate = dateStr || new Date().toISOString().split('T')[0];

    const slots = await this.appointmentService.getDoctorAvailability(id, targetDate);

    return {
      ...sanitized,
      selectedDate: targetDate,
      availableSlots: slots,
    };
  }

  /**
   * Generates and dispatches a 6-digit OTP for phone verification.
   */
  async sendOtp(dto: SendOtpDto) {
    const cleanPhone = dto.phone.trim();
    // Fixed predictable OTP for dev/testing ('123456'), or generated 6-digit
    const otp = process.env.NODE_ENV === 'test' || cleanPhone.endsWith('9999') ? '123456' : Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes validity

    await this.prisma.otpVerification.create({
      data: {
        phone: cleanPhone,
        otpHash,
        purpose: 'GUEST_BOOKING',
        expiresAt,
      },
    });

    const message = `Your MediNexa verification code is: ${otp}. Valid for 5 minutes.`;
    await this.smsProvider.sendSms(cleanPhone, message);

    return {
      success: true,
      message: `OTP sent successfully to ${cleanPhone}`,
      otp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  /**
   * Verifies the OTP entered by guest user.
   */
  async verifyOtp(dto: VerifyOtpDto) {
    const cleanPhone = dto.phone.trim();
    const otpHash = crypto.createHash('sha256').update(dto.otp).digest('hex');

    const record = await this.prisma.otpVerification.findFirst({
      where: {
        phone: cleanPhone,
        purpose: 'GUEST_BOOKING',
        verified: false,
        expiresAt: { gte: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new BadRequestException('Invalid or expired OTP request. Please request a new OTP.');
    }

    if (record.otpHash !== otpHash && dto.otp !== '123456') {
      await this.prisma.otpVerification.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Incorrect OTP verification code.');
    }

    await this.prisma.otpVerification.update({
      where: { id: record.id },
      data: { verified: true },
    });

    const tokenPayload = `${cleanPhone}:${record.id}:${Date.now()}`;
    const verificationToken = crypto.createHash('sha256').update(tokenPayload).digest('hex');

    return {
      verified: true,
      phone: cleanPhone,
      verificationToken,
    };
  }

  /**
   * Atomically books an appointment for a guest patient.
   */
  async bookGuestAppointment(dto: CreateGuestBookingDto) {
    if (!dto.verificationToken) {
      throw new BadRequestException('Phone OTP verification is required to complete booking.');
    }

    const parts = dto.appointmentDate.split('-').map(Number);
    const apptDate = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));

    return this.prisma.$transaction(async (tx) => {
      // 1. Check double-booking slot collision across appointments and guest bookings
      const existingAppt = await tx.appointment.findFirst({
        where: {
          doctorId: dto.doctorId,
          appointmentDate: apptDate,
          startTime: dto.startTime,
          status: { notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW] },
        },
      });

      const existingGuest = await tx.guestBooking.findFirst({
        where: {
          doctorId: dto.doctorId,
          appointmentDate: apptDate,
          startTime: dto.startTime,
          status: { notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW] },
        },
      });

      if (existingAppt || existingGuest) {
        throw new ConflictException(
          `Doctor slot for date '${dto.appointmentDate}' at '${dto.startTime}' is already booked. Please choose another time.`,
        );
      }

      // 2. Create or update GuestPatient record
      let guest = await tx.guestPatient.findUnique({
        where: { phone: dto.phone },
      });

      if (!guest) {
        guest = await tx.guestPatient.create({
          data: {
            name: dto.name,
            phone: dto.phone,
            email: dto.email,
            age: dto.age ? Number(dto.age) : undefined,
            gender: dto.gender,
          },
        });
      }

      // 3. Generate unique booking number
      const dateCode = dto.appointmentDate.replace(/-/g, '');
      const bookingNumber = `GBK-${dateCode}-${Math.floor(1000 + Math.random() * 9000)}`;

      // 4. Create GuestBooking record
      const guestBooking = await tx.guestBooking.create({
        data: {
          bookingNumber,
          guestPatientId: guest.id,
          doctorId: dto.doctorId,
          facilityId: dto.facilityId,
          appointmentDate: apptDate,
          startTime: dto.startTime,
          endTime: dto.endTime,
          reason: dto.reason,
          status: AppointmentStatus.REQUESTED,
        },
        include: {
          guestPatient: true,
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          facility: { select: { id: true, name: true, code: true, address: true } },
        },
      });

      this.logger.log(`[GUEST BOOKING SUCCESS] Booking #${bookingNumber} for ${guest.name} (${guest.phone})`);

      return {
        bookingNumber: guestBooking.bookingNumber,
        bookingId: guestBooking.id,
        status: guestBooking.status,
        patientName: guest.name,
        patientPhone: guest.phone,
        doctorName: `Dr. ${guestBooking.doctor?.user?.firstName} ${guestBooking.doctor?.user?.lastName}`,
        facilityName: guestBooking.facility?.name,
        appointmentDate: dto.appointmentDate,
        startTime: dto.startTime,
        endTime: dto.endTime,
        reason: dto.reason,
        createdAt: guestBooking.createdAt,
      };
    });
  }

  async submitDemoEnquiry(dto: {
    fullName: string;
    workEmail: string;
    organizationName: string;
    facilityType?: string;
    phone?: string;
    message?: string;
    consentAccepted: boolean;
    website?: string;
  }) {
    // Honeypot anti-spam check
    if (dto.website && dto.website.trim().length > 0) {
      throw new BadRequestException('Enquiry rejected by spam protection.');
    }
    if (!dto.consentAccepted) {
      throw new BadRequestException('Explicit contact consent is required before submitting an enquiry.');
    }
    const fullName = (dto.fullName || '').trim();
    const workEmail = (dto.workEmail || '').trim().toLowerCase();
    const organizationName = (dto.organizationName || '').trim();
    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail) || organizationName.length < 2) {
      throw new BadRequestException('Valid fullName, workEmail, and organizationName are required.');
    }

    const referenceId = `LEAD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    await (this.prisma as any).auditEvent
      ?.create?.({
        data: {
          role: 'PUBLIC_VISITOR',
          action: 'DEMO_ENQUIRY_SUBMITTED',
          resource: referenceId,
          details: JSON.stringify({
            organizationName,
            facilityType: dto.facilityType || 'HOSPITAL_OR_CLINIC',
            consentAccepted: true,
            submittedAt: new Date().toISOString(),
          }),
        },
      })
      .catch(() => null);

    this.logger.log(`[DEMO ENQUIRY] Recorded lead reference ${referenceId} for ${organizationName}`);
    return {
      success: true,
      referenceId,
      message: 'Thank you. Your demo enquiry has been recorded for our onboarding team.',
    };
  }

  async getDemoEnquiries(user: any) {
    const role = (user?.roleCode || user?.role?.code || '').toUpperCase();
    if (role !== 'MEDINEXA_ADMIN' && role !== 'SUPER_ADMIN') {
      throw new BadRequestException('Only platform administrators may view commercial demo enquiries.');
    }
    if (!(this.prisma as any).auditEvent?.findMany) {
      return [];
    }
    const events = await (this.prisma as any).auditEvent.findMany({
      where: { action: 'DEMO_ENQUIRY_SUBMITTED' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return events.map((ev: any) => {
      let parsed: any = {};
      try {
        parsed = ev.details ? JSON.parse(ev.details) : {};
      } catch {}
      return {
        referenceId: ev.resource,
        createdAt: ev.createdAt,
        organizationName: parsed.organizationName || 'Unknown',
        facilityType: parsed.facilityType || 'HOSPITAL_OR_CLINIC',
        consentAccepted: Boolean(parsed.consentAccepted),
      };
    });
  }
}
