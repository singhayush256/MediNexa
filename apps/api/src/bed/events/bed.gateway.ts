import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { BedStatusChangedEvent, RoleCode } from '@medinexa/types';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ClinicalEventBusService } from '../../common/events/clinical-event-bus.service';
import { isAllowedCorsOrigin } from '../../common/utils/cors-origin.util';
import { PrismaService } from '../../prisma/prisma.service';
import * as jwt from 'jsonwebtoken';

@WebSocketGateway({
  cors: {
    origin: (origin: string, callback: any) => {
      callback(null, isAllowedCorsOrigin(origin));
    },
    credentials: true,
  },
  namespace: '/events',
})
@Injectable()
export class BedGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  private readonly logger = new Logger(BedGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    @Optional() private readonly clinicalEventBus?: ClinicalEventBusService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  onModuleInit() {
    if (this.clinicalEventBus) {
      this.clinicalEventBus.subscribe((event) => {
        try {
          if (!this.server) return;
          const { type, payload } = event;
          if (type === 'notification.created') {
            this.emitNotificationCreated(payload);
          } else if (type === 'bed.transfer.completed') {
            this.emitBedTransferCompleted(payload);
          } else if (type === 'bed.status.changed') {
            this.emitBedStatusChanged(payload);
          } else if (type === 'bed.occupancy.updated') {
            this.emitBedOccupancyUpdated(payload.facilityId, payload.stats);
          } else if (type === 'admission.created') {
            this.emitAdmissionCreated(payload);
          } else if (type === 'admission.discharged') {
            this.emitAdmissionDischarged(payload);
          } else if (type === 'appointment.updated') {
            this.emitAppointmentStatusChanged(payload);
          } else if (type === 'queue.updated') {
            this.emitQueueStatusChanged(payload);
          } else if (type === 'patient.registered.facility' || type === 'PATIENT_REGISTERED_AT_FACILITY') {
            this.emitPatientRegisteredAtFacility(payload);
          } else if (type === 'patient.profile.updated' || type === 'PATIENT_PROFILE_UPDATED') {
            this.emitPatientProfileUpdated(payload);
          }
        } catch (err: any) {
          this.logger.debug(`Real-time event forward error: ${err.message}`);
        }
      });
    }
  }

  afterInit(server: Server) {
    this.logger.log('📡 Real-time WebSocket Gateway initialized on namespace /events');
  }

  private extractAndVerifyUser(client: Socket): any {
    try {
      const isProduction = process.env.NODE_ENV === 'production';
      const rawToken =
        client.handshake.auth?.token ||
        (client.handshake.headers?.authorization?.startsWith('Bearer ')
          ? client.handshake.headers.authorization.slice(7)
          : client.handshake.headers?.authorization) ||
        (!isProduction ? (client.handshake.query?.token as string) : undefined);

      if (!rawToken) {
        return null;
      }

      const devFallback = 'medinexa-dev-jwt-secret-key-change-in-production-day2';
      const jwtSecret = process.env.JWT_SECRET;
      if (isProduction && (!jwtSecret || jwtSecret === devFallback)) {
        this.logger.error('CRITICAL: JWT_SECRET missing or using dev fallback in production WebSocket Gateway!');
        return null;
      }

      const decoded: any = jwt.verify(rawToken, jwtSecret || devFallback);
      return decoded;
    } catch {
      return null;
    }
  }

  handleConnection(client: Socket) {
    const user = this.extractAndVerifyUser(client);
    if (user) {
      (client as any).user = user;
      const effectiveUserId = user.sub || user.id;
      if (effectiveUserId) {
        client.join(`user_${effectiveUserId}`);
      }
      if (user.facilityId) {
        client.join(`facility_${user.facilityId}`);
      }
      // All authenticated MediNexa users (new, existing, patient, doctor, nurse, receptionist, admins)
      // join the shared PHI-free network bed availability room.
      client.join('network_bed_availability');
    } else if (process.env.NODE_ENV === 'production') {
      this.logger.warn(`[WEBSOCKET AUTH] Disconnecting unauthenticated WebSocket client ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    // Socket automatically leaves rooms upon disconnection
  }

  @SubscribeMessage('join_facility')
  handleJoinFacility(@ConnectedSocket() client: Socket, @MessageBody() data: { facilityId: string }) {
    if (!data?.facilityId) return;

    const user = (client as any).user || this.extractAndVerifyUser(client);
    const isProduction = process.env.NODE_ENV === 'production';

    if (user) {
      const role = (user.roleCode || user.role || '').toUpperCase();
      const isCrossOrg = role === 'SUPER_ADMIN' || role === 'MEDINEXA_ADMIN';
      if (isCrossOrg || user.facilityId === data.facilityId) {
        client.join(`facility_${data.facilityId}`);
      } else {
        this.logger.warn(`[WEBSOCKET ISOLATION] Blocked unauthorized join_facility: User ${user.email} -> ${data.facilityId}`);
      }
    } else if (!isProduction) {
      client.join(`facility_${data.facilityId}`);
    } else {
      this.logger.warn(`[WEBSOCKET ISOLATION] Unauthenticated socket attempted to join facility: ${data.facilityId}`);
    }
  }

  @SubscribeMessage('join_user')
  handleJoinUser(@ConnectedSocket() client: Socket, @MessageBody() data: { userId: string }) {
    if (!data?.userId) return;

    const user = (client as any).user || this.extractAndVerifyUser(client);
    const isProduction = process.env.NODE_ENV === 'production';

    if (user) {
      const currentUserId = user.sub || user.id;
      const role = (user.roleCode || user.role || '').toUpperCase();
      const isSuper = role === 'SUPER_ADMIN' || role === 'MEDINEXA_ADMIN';
      if (isSuper || currentUserId === data.userId) {
        client.join(`user_${data.userId}`);
      } else {
        this.logger.warn(`[WEBSOCKET ISOLATION] Blocked unauthorized join_user: User ${currentUserId} -> ${data.userId}`);
      }
    } else if (!isProduction) {
      client.join(`user_${data.userId}`);
    } else {
      this.logger.warn(`[WEBSOCKET ISOLATION] Unauthenticated socket attempted to join user room: ${data.userId}`);
    }
  }

  @SubscribeMessage('join_role')
  handleJoinRole(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { facilityId?: string; roleCode: string },
  ) {
    if (!data?.roleCode) return;

    const user = (client as any).user || this.extractAndVerifyUser(client);
    const isProduction = process.env.NODE_ENV === 'production';

    if (user) {
      const userRole = (user.roleCode || user.role || '').toUpperCase();
      const targetRole = data.roleCode.toUpperCase();
      const isSuper = userRole === 'SUPER_ADMIN' || userRole === 'MEDINEXA_ADMIN';
      if (isSuper || userRole === targetRole) {
        if (data.facilityId && (isSuper || user.facilityId === data.facilityId)) {
          client.join(`role_${data.facilityId}_${data.roleCode}`);
        }
        client.join(`role_${data.roleCode}`);
      }
    } else if (!isProduction) {
      if (data.facilityId) {
        client.join(`role_${data.facilityId}_${data.roleCode}`);
      }
      client.join(`role_${data.roleCode}`);
    }
  }

  @SubscribeMessage('join_network_bed_availability')
  handleJoinNetworkBedAvailability(@ConnectedSocket() client: Socket) {
    const user = (client as any).user || this.extractAndVerifyUser(client);
    const isProduction = process.env.NODE_ENV === 'production';
    if (user || !isProduction) {
      client.join('network_bed_availability');
    }
  }

  private emitNetworkBedAvailabilityUpdated(eventType: string, facilityId?: string, stats?: any) {
    if (!this.server) return;
    // Sanitized PHI-free network aggregate broadcast for all eligible connected users
    const sanitizedStats = stats
      ? {
          facilityId: stats.facilityId || facilityId,
          totalBeds: stats.totalBeds,
          occupiedBeds: stats.occupiedBeds,
          availableBeds: stats.availableBeds,
          reservedBeds: stats.reservedBeds,
          cleaningBeds: stats.cleaningBeds,
          maintenanceBeds: stats.maintenanceBeds,
          inventoryRegistered: stats.inventoryRegistered,
          occupancyRate: stats.occupancyRate,
          status: stats.status,
          lastUpdated: stats.lastUpdated,
        }
      : undefined;
    this.server.to('network_bed_availability').emit('network.bed.availability.updated', {
      eventType,
      facilityId: facilityId || null,
      stats: sanitizedStats,
      timestamp: new Date().toISOString(),
    });
  }

  emitBedStatusChanged(event: BedStatusChangedEvent) {
    if (this.server && event.facilityId) {
      this.server.to(`facility_${event.facilityId}`).emit('bed.status.changed', event);
      this.emitNetworkBedAvailabilityUpdated('bed.status.changed', event.facilityId);
    }
  }

  emitBedOccupancyUpdated(facilityId: string, stats: any) {
    if (this.server && facilityId) {
      const payload = { facilityId, stats, timestamp: new Date().toISOString() };
      this.server.to(`facility_${facilityId}`).emit('bed.occupancy.updated', payload);
      this.emitNetworkBedAvailabilityUpdated('bed.occupancy.updated', facilityId, stats);
    }
  }

  emitBedTransferCompleted(transferData: any) {
    if (this.server) {
      const payload = { ...transferData, timestamp: new Date().toISOString() };
      if (transferData.facilityId) {
        this.server.to(`facility_${transferData.facilityId}`).emit('bed.transfer.completed', payload);
      }
      if (transferData.patientUserId) {
        this.server.to(`user_${transferData.patientUserId}`).emit('bed.transfer.completed', payload);
      }
      this.emitNetworkBedAvailabilityUpdated('bed.transfer.completed', transferData.facilityId);
    }
  }

  emitBedBookingCreated(bookingData: any) {
    if (this.server) {
      const payload = { ...bookingData, timestamp: new Date().toISOString() };
      if (bookingData.facilityId) {
        this.server.to(`facility_${bookingData.facilityId}`).emit('bed.booking.created', payload);
      }
      if (bookingData.patientUserId) {
        this.server.to(`user_${bookingData.patientUserId}`).emit('bed.booking.created', payload);
      }
      this.emitNetworkBedAvailabilityUpdated('bed.booking.created', bookingData.facilityId);
    }
  }

  emitAdmissionCreated(admissionData: any) {
    if (this.server) {
      const payload = { ...admissionData, timestamp: new Date().toISOString() };
      if (admissionData.facilityId) {
        this.server.to(`facility_${admissionData.facilityId}`).emit('admission.created', payload);
      }
      if (admissionData.patientUserId) {
        this.server.to(`user_${admissionData.patientUserId}`).emit('admission.created', payload);
      }
      this.emitNetworkBedAvailabilityUpdated('admission.created', admissionData.facilityId);
    }
  }

  emitAdmissionDischarged(dischargeData: any) {
    if (this.server) {
      const payload = { ...dischargeData, timestamp: new Date().toISOString() };
      if (dischargeData.facilityId) {
        this.server.to(`facility_${dischargeData.facilityId}`).emit('admission.discharged', payload);
      }
      if (dischargeData.patientUserId) {
        this.server.to(`user_${dischargeData.patientUserId}`).emit('admission.discharged', payload);
      }
      this.emitNetworkBedAvailabilityUpdated('admission.discharged', dischargeData.facilityId);
    }
  }

  emitNotificationCreated(notification: any) {
    if (this.server) {
      const payload = { ...notification, timestamp: notification.createdAt || new Date().toISOString() };
      if (notification.userId) {
        this.server.to(`user_${notification.userId}`).emit('notification.created', payload);
      }
      if (notification.facilityId) {
        this.server.to(`facility_${notification.facilityId}`).emit('notification.created', payload);
      }
    }
  }

  emitAppointmentStatusChanged(appointmentData: any) {
    if (this.server) {
      const payload = { ...appointmentData, timestamp: new Date().toISOString() };
      if (appointmentData.facilityId) {
        this.server.to(`facility_${appointmentData.facilityId}`).emit('appointment.status.changed', payload);
      }
      if (appointmentData.patientUserId) {
        this.server.to(`user_${appointmentData.patientUserId}`).emit('appointment.status.changed', payload);
      }
    }
  }

  emitQueueStatusChanged(queueData: any) {
    if (this.server && queueData.facilityId) {
      const payload = { ...queueData, timestamp: new Date().toISOString() };
      this.server.to(`facility_${queueData.facilityId}`).emit('queue.status.changed', payload);
    }
  }

  emitPatientRegisteredAtFacility(registrationData: any) {
    if (this.server) {
      const payload = {
        patientId: registrationData.patientId,
        uhid: registrationData.uhid,
        hospitalRegistrationId: registrationData.hospitalRegistrationId || registrationData.id,
        mrn: registrationData.mrn,
        displayName: registrationData.displayName || registrationData.name || 'Patient',
        registrationStatus: registrationData.registrationStatus || registrationData.status || 'REGISTERED',
        facilityId: registrationData.facilityId,
        timestamp: registrationData.timestamp || new Date().toISOString(),
      };
      // Broadcast only to facility-scoped room to prevent cross-hospital eavesdropping
      if (registrationData.facilityId) {
        this.server.to(`facility_${registrationData.facilityId}`).emit('patient.registered.facility', payload);
        this.server.to(`facility_${registrationData.facilityId}`).emit('PATIENT_REGISTERED_AT_FACILITY', payload);
      }
    }
  }

  emitMedicineCommunicationChanged(commData: any) {
    if (this.server) {
      const payload = {
        patientId: commData.patientId,
        enabled: commData.enabled,
        status: commData.enabled ? 'ON' : 'OFF',
        notificationStatus: commData.enabled ? 'ACTIVE' : 'DISABLED',
        scoreStatus: commData.enabled ? 'ACTIVE' : 'PROTECTED',
        reason: commData.reason,
        reasonNote: commData.reasonNote,
        facilityId: commData.facilityId,
        updatedBy: commData.updatedBy,
        updatedByRole: commData.updatedByRole,
        timestamp: commData.timestamp || new Date().toISOString(),
      };
      if (commData.facilityId) {
        this.server.to(`facility_${commData.facilityId}`).emit('medicine.communication.changed', payload);
        this.server.to(`facility_${commData.facilityId}`).emit('MEDICINE_COMMUNICATION_CHANGED', payload);
      }
      if (commData.patientUserId) {
        this.server.to(`user_${commData.patientUserId}`).emit('medicine.communication.changed', payload);
        this.server.to(`user_${commData.patientUserId}`).emit('MEDICINE_COMMUNICATION_CHANGED', payload);
      }
    }
  }

  emitPatientProfileUpdated(data: any) {
    if (this.server) {
      const payload = {
        patientId: data.patientId,
        uhid: data.uhid,
        phone: data.phone,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        address: data.address,
        bloodGroup: data.bloodGroup,
        emergencyContacts: data.emergencyContacts,
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
      // Broadcast only to facility-scoped room and patient's user room to protect PHI/PII
      if (data.facilityId) {
        this.server.to(`facility_${data.facilityId}`).emit('patient.profile.updated', payload);
        this.server.to(`facility_${data.facilityId}`).emit('PATIENT_PROFILE_UPDATED', payload);
      }
      const targetUserId = data.userId || data.patientUserId || data.patientId;
      if (targetUserId) {
        this.server.to(`user_${targetUserId}`).emit('patient.profile.updated', payload);
        this.server.to(`user_${targetUserId}`).emit('PATIENT_PROFILE_UPDATED', payload);
      }
    }
  }

  // =========================================================================
  // Authenticated & Session-Authorized WebRTC Telemedicine Signaling
  // =========================================================================

  private async verifyTelemedicineAuthorization(client: Socket, sessionId: string): Promise<any | null> {
    const user = (client as any).user || this.extractAndVerifyUser(client);
    if (!user || !sessionId) return null;

    if (!this.prisma) {
      return user;
    }

    const session = await this.prisma.telemedicineSession.findUnique({
      where: { id: sessionId },
      include: { doctor: true, patient: true },
    });
    if (!session) return null;

    const userRole = (user.roleCode || user.role?.code || user.role || '').toUpperCase();
    const userId = user.sub || user.id;
    const userFacilityId = user.facilityId || user.facility?.id;

    if (userRole === RoleCode.MEDINEXA_ADMIN || userRole === RoleCode.SUPER_ADMIN) {
      return user;
    }

    if (userFacilityId && session.facilityId !== userFacilityId) {
      return null;
    }

    const isDoctor = session.doctor?.userId === userId || session.doctorId === user.doctorProfile?.id;
    const isPatient = session.patient?.userId === userId || session.patientId === user.patientProfile?.id;
    const isFacilityAdmin = userRole === RoleCode.HOSPITAL_ADMIN;

    if (!isDoctor && !isPatient && !isFacilityAdmin) {
      return null;
    }
    return user;
  }

  @SubscribeMessage('telemed:join')
  async handleTelemedJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string },
  ) {
    if (!data?.sessionId) return;
    const user = await this.verifyTelemedicineAuthorization(client, data.sessionId);
    if (!user) {
      client.emit('telemed:error', {
        sessionId: data.sessionId,
        message: 'Unauthorized to join this telemedicine consultation room.',
      });
      return;
    }

    const room = `telemed_${data.sessionId}`;
    const userId = user.sub || user.id;
    const role = (user.roleCode || user.role?.code || user.role || '').toUpperCase();

    // Inspect existing peers BEFORE joining so join-order never stalls WebRTC offer creation
    const existingPeers: Array<{ userId?: string; role?: string }> = [];
    try {
      const socketsInRoom = await this.server.in(room).fetchSockets();
      for (const s of socketsInRoom) {
        if (s.id !== client.id) {
          existingPeers.push({
            userId: (s as any).telemedUserId,
            role: (s as any).telemedRole,
          });
        }
      }
    } catch {}

    client.join(room);
    const rooms: Set<string> = (client as any).telemedRooms || new Set<string>();
    rooms.add(data.sessionId);
    (client as any).telemedRooms = rooms;
    (client as any).telemedUserId = userId;
    (client as any).telemedRole = role;

    client.emit('telemed:room-peers', {
      sessionId: data.sessionId,
      peers: existingPeers,
    });

    client.to(room).emit('telemed:peer-joined', {
      sessionId: data.sessionId,
      userId,
      role,
    });
  }

  @SubscribeMessage('telemed:media-state')
  handleTelemedMediaState(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string; isMicOn: boolean; isCamOn: boolean },
  ) {
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    if (!data?.sessionId || !rooms?.has(data.sessionId)) return;
    client.to(`telemed_${data.sessionId}`).emit('telemed:media-state', {
      sessionId: data.sessionId,
      isMicOn: data.isMicOn,
      isCamOn: data.isCamOn,
    });
  }

  @SubscribeMessage('telemed:call-ended')
  handleTelemedCallEnded(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string; endedBy?: string },
  ) {
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    if (!data?.sessionId || !rooms?.has(data.sessionId)) return;
    client.to(`telemed_${data.sessionId}`).emit('telemed:call-ended', {
      sessionId: data.sessionId,
      endedBy: data.endedBy || (client as any).telemedRole || 'PARTICIPANT',
    });
  }

  @SubscribeMessage('telemed:offer')
  handleTelemedOffer(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string; sdp: any },
  ) {
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    if (!data?.sessionId || !data?.sdp || !rooms?.has(data.sessionId)) return;
    client.to(`telemed_${data.sessionId}`).emit('telemed:offer', {
      sessionId: data.sessionId,
      sdp: data.sdp,
    });
  }

  @SubscribeMessage('telemed:answer')
  handleTelemedAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string; sdp: any },
  ) {
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    if (!data?.sessionId || !data?.sdp || !rooms?.has(data.sessionId)) return;
    client.to(`telemed_${data.sessionId}`).emit('telemed:answer', {
      sessionId: data.sessionId,
      sdp: data.sdp,
    });
  }

  @SubscribeMessage('telemed:ice-candidate')
  handleTelemedIceCandidate(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string; candidate: any },
  ) {
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    if (!data?.sessionId || !data?.candidate || !rooms?.has(data.sessionId)) return;
    client.to(`telemed_${data.sessionId}`).emit('telemed:ice-candidate', {
      sessionId: data.sessionId,
      candidate: data.candidate,
    });
  }

  @SubscribeMessage('telemed:leave')
  handleTelemedLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionId: string },
  ) {
    if (!data?.sessionId) return;
    const room = `telemed_${data.sessionId}`;
    client.leave(room);
    const rooms: Set<string> | undefined = (client as any).telemedRooms;
    rooms?.delete(data.sessionId);
    client.to(room).emit('telemed:peer-left', { sessionId: data.sessionId });
  }
}



