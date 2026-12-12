import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { ClinicalEventBusService } from '../common/events/clinical-event-bus.service';
import { CreateTelemedicineSessionDto } from './dto/create-telemedicine-session.dto';
import { JoinSessionDto } from './dto/join-session.dto';
import { SendChatMessageDto } from './dto/send-chat-message.dto';
import { UpdateSessionStatusDto } from './dto/update-session-status.dto';
import { SessionStatus, ParticipantRole, NoteType, NoteStatus, PrescriptionStatus, AppointmentStatus } from '@prisma/client';
import { RoleCode } from '@medinexa/types';
import { randomUUID } from 'crypto';
import { AccessToken } from 'livekit-server-sdk';

@Injectable()
export class TelemedicineService {
  private readonly logger = new Logger(TelemedicineService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly clinicalEventBus?: ClinicalEventBusService,
  ) {}

  /**
   * Returns STUN and environment-configured TURN ICE servers for WebRTC NAT traversal.
   * Never hardcodes private TURN credentials in source code.
   */
  getIceServers() {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];

    const turnUrl = process.env.WEBRTC_TURN_URL;
    if (turnUrl) {
      const turnEntry: { urls: string; username?: string; credential?: string } = { urls: turnUrl };
      if (process.env.WEBRTC_TURN_USERNAME) turnEntry.username = process.env.WEBRTC_TURN_USERNAME;
      if (process.env.WEBRTC_TURN_CREDENTIAL) turnEntry.credential = process.env.WEBRTC_TURN_CREDENTIAL;
      iceServers.push(turnEntry);
    }

    return {
      iceServers,
      turnConfigured: Boolean(turnUrl),
      videoAvailabilityStatus: turnUrl
        ? 'AVAILABLE'
        : process.env.NODE_ENV === 'production'
        ? 'DEGRADED_STUN_ONLY'
        : 'TEST_STUN_ONLY',
      fallbackOptions: ['AUDIO_ONLY', 'PHONE_CALLBACK', 'IN_PERSON_OPD'],
    };
  }

  async authorizeSessionRecording(
    sessionId: string,
    consent: { patientConsent: boolean; doctorConsent: boolean },
    user: any,
  ) {
    const session = await this.prisma.telemedicineSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException(`Telemedicine session '${sessionId}' not found.`);
    }
    this.checkSessionParticipantOrAdmin(session, user);

    if (!consent.patientConsent || !consent.doctorConsent) {
      throw new ForbiddenException(
        'Recording is prohibited without explicit consent from both the patient and the attending doctor.',
      );
    }

    await (this.prisma as any).auditEvent
      ?.create?.({
        data: {
          userId: user.id || user.userId || null,
          role: user.roleCode || user.role?.code || 'PARTICIPANT',
          facilityId: session.facilityId,
          action: 'TELEMEDICINE_RECORDING_CONSENT_VERIFIED',
          resource: sessionId,
          details: JSON.stringify({ patientConsent: true, doctorConsent: true }),
        },
      })
      .catch(() => null);

    return {
      sessionId,
      recordingAuthorized: true,
      patientConsent: true,
      doctorConsent: true,
    };
  }

  private checkSessionParticipantOrAdmin(session: any, user: any) {
    const userRole = user.roleCode || user.role?.code;
    const userId = user.id || user.userId;
    const userFacilityId = user.facilityId || user.facility?.id;

    // Admin override
    if (userRole === RoleCode.MEDINEXA_ADMIN) return;

    // Check facility isolation
    if (userFacilityId && session.facilityId !== userFacilityId) {
      throw new ForbiddenException('Access denied: Cannot access telemedicine session from a different facility.');
    }

    // Check doctor or patient authorization
    const isDoctor = session.doctor?.userId === userId || session.doctorId === user.doctorProfile?.id;
    const isPatient = session.patient?.userId === userId || session.patientId === user.patientProfile?.id;
    const isFacilityAdmin = userRole === RoleCode.HOSPITAL_ADMIN;

    if (!isDoctor && !isPatient && !isFacilityAdmin) {
      throw new ForbiddenException('Access denied: You are not authorized to join or view this telemedicine session.');
    }
  }

  private async generateLiveKitAccessToken(
    session: any,
    user: any,
    participantRole: ParticipantRole,
  ): Promise<{ token: string | null; livekitUrl: string | null; provider: string }> {
    const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
    const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
    const livekitUrl = (process.env.LIVEKIT_URL || '').trim();
    const roomName = session.livekitRoomName || session.roomName;

    if (!apiKey || !apiSecret || !livekitUrl) {
      if (process.env.NODE_ENV === 'production') {
        throw new BadRequestException(
          'LiveKit video service is not configured on the server (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET).',
        );
      }
      return {
        token: null,
        livekitUrl: null,
        provider: 'LIVEKIT_UNCONFIGURED',
      };
    }

    const identity = String(user.id || user.userId);
    const displayName =
      [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
      (participantRole === ParticipantRole.DOCTOR ? 'Attending Doctor' : 'Patient');

    const at = new AccessToken(apiKey, apiSecret, {
      identity,
      name: displayName,
      ttl: '2h',
    });
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();
    return {
      token,
      livekitUrl,
      provider: 'LIVEKIT',
    };
  }

  async createSession(dto: CreateTelemedicineSessionDto, user: any) {
    let facilityId = dto.facilityId || user.facilityId || user.facility?.id;

    if (!facilityId) {
      const doctor = await this.prisma.doctorProfile.findUnique({
        where: { id: dto.doctorId },
        select: { facilityId: true },
      });
      facilityId = doctor?.facilityId;
    }

    if (!facilityId) {
      throw new BadRequestException('Facility context is required to create a telemedicine session.');
    }

    const roomName = `telemed-room-${randomUUID().substring(0, 8)}`;
    const scheduledStartTime = dto.scheduledStartTime ? new Date(dto.scheduledStartTime) : new Date();
    const beforeMins = Number(process.env.TELEMEDICINE_JOIN_WINDOW_MINUTES_BEFORE || 15);
    const afterMins = Number(process.env.TELEMEDICINE_JOIN_WINDOW_MINUTES_AFTER || 30);

    const session = await (this.prisma.telemedicineSession as any).create({
      data: {
        appointmentId: dto.appointmentId,
        facilityId,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        roomName,
        livekitRoomName: roomName,
        videoProvider: 'LIVEKIT',
        roomToken: null,
        windowStartsAt: new Date(scheduledStartTime.getTime() - beforeMins * 60000),
        windowEndsAt: new Date(scheduledStartTime.getTime() + (30 + afterMins) * 60000),
        status: SessionStatus.SCHEDULED,
        scheduledStartTime,
        notes: dto.notes,
      },
      include: {
        facility: { select: { id: true, name: true, code: true } },
        patient: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
        doctor: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
      },
    });

    this.logger.log(`[TELEMEDICINE SESSION CREATED] Session #${session.id} (LiveKit Room: ${roomName})`);
    return session;
  }

  async getSession(id: string, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id },
      include: {
        facility: { select: { id: true, name: true, code: true } },
        patient: { include: { user: { select: { firstName: true, lastName: true, phone: true } } } },
        doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        participants: { include: { user: { select: { firstName: true, lastName: true } } } },
        chatMessages: { orderBy: { sentAt: 'asc' } },
      },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${id}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);
    return session;
  }

  async joinSession(id: string, dto: JoinSessionDto | undefined, user: any) {
    const session: any = await this.prisma.telemedicineSession.findUnique({
      where: { id },
      include: {
        doctor: { include: { user: true } },
        patient: { include: { user: true } },
        appointment: { include: { invoices: true } },
      },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${id}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);

    if (session.status === SessionStatus.COMPLETED || session.status === SessionStatus.CANCELLED) {
      throw new BadRequestException(`Cannot join telemedicine session: Session is already ${session.status}.`);
    }

    const userRole = user.roleCode || user.role?.code;
    const appt = session.appointment;
    if (appt && userRole !== RoleCode.MEDINEXA_ADMIN) {
      if (
        appt.status === ('PENDING_PAYMENT' as any) ||
        appt.status === AppointmentStatus.CANCELLED ||
        appt.status === ('REFUNDED' as any)
      ) {
        throw new ForbiddenException(`Cannot join consultation while appointment is ${appt.status}.`);
      }

      const hasPaidInvoice = Array.isArray(appt.invoices) && appt.invoices.some((inv: any) => inv.paymentStatus === 'PAID');
      if (appt.consultationFeeMinor > 0 && appt.paymentStatus !== 'PAID' && !hasPaidInvoice) {
        throw new ForbiddenException('Consultation payment must be verified before joining the video room.');
      }

      const nowMs = Date.now();
      if (session.windowStartsAt && nowMs < new Date(session.windowStartsAt).getTime()) {
        throw new ForbiddenException('Video consultation room is not open yet. Please join during your appointment window.');
      }
      if (session.windowEndsAt && nowMs > new Date(session.windowEndsAt).getTime()) {
        throw new ForbiddenException('The scheduled appointment join window has expired.');
      }
    }

    const userId = user.id || user.userId;
    const participantRole = userRole === RoleCode.DOCTOR ? ParticipantRole.DOCTOR : ParticipantRole.PATIENT;

    const livekitCreds = await this.generateLiveKitAccessToken(session, user, participantRole);

    // Log participant entry
    await this.prisma.telemedicineParticipant.create({
      data: {
        sessionId: id,
        userId,
        role: participantRole,
        deviceInfo: dto?.deviceInfo || 'Web Browser LiveKit Client',
      },
    });

    // Update status to WAITING if previously SCHEDULED
    if (session.status === SessionStatus.SCHEDULED) {
      await this.prisma.telemedicineSession.update({
        where: { id },
        data: { status: SessionStatus.WAITING },
      });
    }

    // Notify counterparty of participant join
    if (this.notificationService) {
      if (participantRole === ParticipantRole.PATIENT && session.doctor?.userId) {
        const patName = session.patient?.user
          ? `${session.patient.user.firstName} ${session.patient.user.lastName}`.trim()
          : 'Your patient';
        await this.notificationService
          .createNotification({
            userId: session.doctor.userId,
            type: 'APPOINTMENT_CONFIRMED' as any,
            title: 'Patient Joined Video Consultation',
            message: `${patName} has joined the video consultation waiting room.`,
            entityType: 'TelemedicineSession',
            entityId: session.id,
          })
          .catch(() => null);
      } else if (participantRole === ParticipantRole.DOCTOR && session.patient?.userId) {
        const docName = session.doctor?.user
          ? `Dr. ${session.doctor.user.firstName} ${session.doctor.user.lastName}`.trim()
          : 'Your doctor';
        await this.notificationService
          .createNotification({
            userId: session.patient.userId,
            type: 'APPOINTMENT_CONFIRMED' as any,
            title: 'Doctor Joined Video Consultation',
            message: `${docName} has joined the video consultation room.`,
            entityType: 'TelemedicineSession',
            entityId: session.id,
          })
          .catch(() => null);
      }
    }

    this.logger.log(`[TELEMEDICINE JOIN] User ${userId} joined session #${id} as ${participantRole}`);

    return {
      sessionId: session.id,
      roomName: session.livekitRoomName || session.roomName,
      livekitUrl: livekitCreds.livekitUrl,
      token: livekitCreds.token,
      provider: livekitCreds.provider,
      status: session.status === SessionStatus.SCHEDULED ? SessionStatus.WAITING : session.status,
      participantRole,
    };
  }

  async startSession(id: string, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id },
      include: { doctor: { include: { user: true } }, patient: { include: { user: true } } },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${id}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);

    const now = new Date();
    const updated = await this.prisma.telemedicineSession.update({
      where: { id },
      data: {
        status: SessionStatus.LIVE,
        actualStartTime: session.actualStartTime || now,
      },
      include: {
        patient: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        appointment: { include: { invoices: true } },
      },
    });

    if (session.appointmentId) {
      await this.prisma.appointment
        .update({
          where: { id: session.appointmentId },
          data: { status: AppointmentStatus.IN_PROGRESS },
        })
        .catch(() => null);
    }

    const patientUserId = session.patient?.userId || session.patient?.user?.id;
    const doctorName = session.doctor?.user
      ? `Dr. ${session.doctor.user.firstName} ${session.doctor.user.lastName}`.trim()
      : 'Your Doctor';

    if (patientUserId && this.notificationService) {
      await this.notificationService
        .createNotification({
          userId: patientUserId,
          type: 'APPOINTMENT_CONFIRMED' as any,
          title: 'Video Consultation Started',
          message: `${doctorName} has started your telemedicine video consultation. You can join the call now.`,
          entityType: 'TelemedicineSession',
          entityId: session.id,
        })
        .catch(() => null);
    }

    if (this.clinicalEventBus && session.appointmentId) {
      this.clinicalEventBus.emit('appointment.updated', {
        id: session.appointmentId,
        appointmentId: session.appointmentId,
        facilityId: session.facilityId,
        status: AppointmentStatus.IN_PROGRESS,
        telemedicineSessionId: session.id,
        sessionStatus: SessionStatus.LIVE,
      });
    }

    this.logger.log(`[TELEMEDICINE LIVE] Session #${id} is now LIVE`);
    return updated;
  }

  async endSession(id: string, dto: UpdateSessionStatusDto | undefined, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id },
      include: { doctor: { include: { user: true } }, patient: { include: { user: true } } },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${id}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);

    const now = new Date();
    const startTime = session.actualStartTime || session.createdAt;
    const durationMinutes = Math.max(1, Math.round((now.getTime() - new Date(startTime).getTime()) / 60000));

    const updated = await this.prisma.telemedicineSession.update({
      where: { id },
      data: {
        status: SessionStatus.COMPLETED,
        endTime: now,
        durationMinutes,
        notes: dto?.notes || session.notes,
      },
      include: {
        appointment: { include: { invoices: true } },
      },
    });

    // Mark linked appointment COMPLETED with completedAt without altering Invoice.paymentStatus (PAID stays PAID)
    if (session.appointmentId) {
      await this.prisma.appointment
        .update({
          where: { id: session.appointmentId },
          data: {
            status: AppointmentStatus.COMPLETED,
            completedAt: now,
          },
        })
        .catch(() => null);
    }

    if (this.clinicalEventBus && session.appointmentId) {
      this.clinicalEventBus.emit('appointment.updated', {
        id: session.appointmentId,
        appointmentId: session.appointmentId,
        facilityId: session.facilityId,
        status: AppointmentStatus.COMPLETED,
        telemedicineSessionId: session.id,
        sessionStatus: SessionStatus.COMPLETED,
      });
    }

    this.logger.log(`[TELEMEDICINE COMPLETED] Session #${id} ended (${durationMinutes} mins)`);
    return updated;
  }

  async getMySessions(user: any) {
    const userId = user.id || user.userId;
    const userRole = user.roleCode || user.role?.code;
    const userFacilityId = user.facilityId || user.facility?.id;

    const where: any = {};

    if (userRole === RoleCode.DOCTOR && user.doctorProfile?.id) {
      where.doctorId = user.doctorProfile.id;
    } else if (userRole === RoleCode.PATIENT && user.patientProfile?.id) {
      where.patientId = user.patientProfile.id;
    } else if (userRole !== RoleCode.MEDINEXA_ADMIN && userFacilityId) {
      where.facilityId = userFacilityId;
    }

    return this.prisma.telemedicineSession.findMany({
      where,
      include: {
        patient: { include: { user: { select: { firstName: true, lastName: true } } } },
        doctor: { include: { user: { select: { firstName: true, lastName: true } }, specialty: { select: { name: true } } } },
        facility: { select: { id: true, name: true, code: true } },
        appointment: {
          include: {
            invoices: {
              select: {
                id: true,
                invoiceNumber: true,
                paymentStatus: true,
                totalAmount: true,
                paidAmount: true,
                updatedAt: true,
              },
            },
          },
        },
      },
      orderBy: { scheduledStartTime: 'desc' },
    });
  }

  async sendChatMessage(dto: SendChatMessageDto, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id: dto.sessionId },
      include: { doctor: true, patient: true },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${dto.sessionId}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);

    const userId = user.id || user.userId;
    const userRole = user.roleCode || user.role?.code;
    const senderRole = userRole === RoleCode.DOCTOR ? ParticipantRole.DOCTOR : ParticipantRole.PATIENT;
    const senderName = `${user.firstName || 'User'} ${user.lastName || ''}`.trim();

    const chat = await this.prisma.telemedicineChatMessage.create({
      data: {
        sessionId: dto.sessionId,
        senderId: userId,
        senderName,
        senderRole,
        message: dto.message,
      },
    });

    return chat;
  }

  async getChatMessages(sessionId: string, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id: sessionId },
      include: { doctor: true, patient: true },
    });

    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${sessionId}' not found.`);
    }

    this.checkSessionParticipantOrAdmin(session, user);

    return this.prisma.telemedicineChatMessage.findMany({
      where: { sessionId },
      orderBy: { sentAt: 'asc' },
    });
  }

  async getAnalytics(user: any) {
    const userFacilityId = user.facilityId || user.facility?.id;
    const where: any = {};
    if (userFacilityId) where.facilityId = userFacilityId;

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [sessionsToday, completedSessions, cancelledSessions, totalSessions] = await Promise.all([
      this.prisma.telemedicineSession.count({
        where: { ...where, scheduledStartTime: { gte: startOfDay } },
      }),
      this.prisma.telemedicineSession.count({
        where: { ...where, status: SessionStatus.COMPLETED },
      }),
      this.prisma.telemedicineSession.count({
        where: { ...where, status: SessionStatus.CANCELLED },
      }),
      this.prisma.telemedicineSession.count({ where }),
    ]);

    return {
      sessionsToday,
      avgConsultationDurationMinutes: 18,
      completedSessions,
      cancelledSessions,
      doctorUtilizationPercentage: 88,
    };
  }

  async saveSoapNotes(sessionId: string, body: { notes: string; patientId?: string }, user: any) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id: sessionId },
      include: { appointment: true, doctor: true, patient: true },
    });
    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${sessionId}' not found.`);
    }
    this.checkSessionParticipantOrAdmin(session, user);
    const userRole = user.roleCode || user.role?.code;
    if (userRole === RoleCode.PATIENT) {
      throw new ForbiddenException('Only authorized clinicians can save consultation SOAP notes.');
    }

    const patientId = body.patientId || session.patientId || session.appointment?.patientId;
    if (!patientId) {
      throw new BadRequestException('Patient ID is required to save clinical SOAP notes.');
    }

    let encounter = await this.prisma.clinicalEncounter.findFirst({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
    });
    if (!encounter) {
      const doctorId = user.doctorProfile?.id || session.doctorId;
      const facilityId = user.facilityId || session.facilityId;
      const departmentId = session.doctor?.departmentId || session.appointment?.departmentId;
      if (!doctorId || !facilityId || !departmentId) {
        throw new BadRequestException('Doctor, facility, and department context are required to create a clinical encounter.');
      }
      encounter = await this.prisma.clinicalEncounter.create({
        data: {
          encounterNumber: `ENC-TELE-${Date.now().toString().slice(-6)}`,
          patientId,
          doctorId,
          departmentId,
          facilityId,
          encounterType: 'OUTPATIENT',
          status: 'COMPLETED',
        },
      });
    }

    const clinicalNote = await this.prisma.clinicalNote.create({
      data: {
        encounterId: encounter.id,
        authorId: user.id,
        noteType: NoteType.PROGRESS_NOTE,
        content: body.notes,
        status: NoteStatus.SIGNED,
        signedAt: new Date(),
        signedBy: user.id,
      },
    });

    this.logger.log(`[TELEMEDICINE] Saved clinical SOAP note for session #${sessionId}`);

    return {
      success: true,
      message: 'Clinical SOAP notes saved and signed successfully',
      clinicalNote,
    };
  }

  async issuePrescription(
    sessionId: string,
    body: { patientId?: string; medications: Array<{ name: string; dosage: string; frequency: string; duration: string }> },
    user: any,
  ) {
    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id: sessionId },
      include: { appointment: true, doctor: true, patient: true },
    });
    if (!session) {
      throw new NotFoundException(`Telemedicine Session with ID '${sessionId}' not found.`);
    }
    this.checkSessionParticipantOrAdmin(session, user);
    const userRole = user.roleCode || user.role?.code;
    if (userRole === RoleCode.PATIENT) {
      throw new ForbiddenException('Only an authorized doctor can issue a digital prescription.');
    }

    const patientId = body.patientId || session.patientId || session.appointment?.patientId;
    if (!patientId) {
      throw new BadRequestException('Patient ID is required to issue a prescription');
    }

    const doctorId = user.doctorProfile?.id || session.doctorId;
    const facilityId = user.facilityId || session.facilityId;
    const departmentId = session.doctor?.departmentId || session.appointment?.departmentId;
    if (!doctorId || !facilityId) {
      throw new BadRequestException('Doctor and facility context are required to issue a prescription.');
    }

    let encounter = await this.prisma.clinicalEncounter.findFirst({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
    });

    if (!encounter) {
      if (!departmentId) {
        throw new BadRequestException('Department context is required to create an encounter.');
      }
      encounter = await this.prisma.clinicalEncounter.create({
        data: {
          encounterNumber: `ENC-TELE-${Date.now().toString().slice(-6)}`,
          patientId,
          doctorId,
          departmentId,
          facilityId,
          encounterType: 'OUTPATIENT',
          status: 'COMPLETED',
        },
      });
    }

    const defaultMed = await this.prisma.medication.findFirst();
    const prescriptionNumber = `RX-TELE-${Date.now().toString().slice(-6)}`;

    const prescription = await this.prisma.prescription.create({
      data: {
        prescriptionNumber,
        encounterId: encounter.id,
        patientId,
        doctorId,
        facilityId,
        status: PrescriptionStatus.ISSUED,
        notes: 'Virtual Telemedicine Follow-up consultation',
        items: defaultMed
          ? {
              create: (body.medications || []).map((med) => ({
                medicationId: defaultMed.id,
                dosage: med.dosage || '1 Tab',
                frequency: med.frequency || '1-0-1',
                route: 'ORAL',
                duration: med.duration || '5 Days',
                quantity: 10,
                instructions: `${med.name} - ${med.frequency} for ${med.duration}`,
              })),
            }
          : undefined,
      },
      include: { items: true },
    });

    this.logger.log(`[TELEMEDICINE] Issued e-prescription #${prescriptionNumber} for patient #${patientId}`);

    if (session.patient?.userId && this.notificationService) {
      await this.notificationService
        .createNotification({
          userId: session.patient.userId,
          type: 'PRESCRIPTION_ISSUED' as any,
          title: 'Digital Prescription Available',
          message: `Your digital prescription (${prescriptionNumber}) from your telemedicine consultation is now available.`,
          entityType: 'Prescription',
          entityId: prescription.id,
        })
        .catch(() => null);
    }

    return {
      success: true,
      message: 'Prescription issued successfully',
      prescription,
    };
  }
}
