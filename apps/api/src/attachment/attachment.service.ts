import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IStorageProvider, STORAGE_PROVIDER_TOKEN } from '../storage/storage-provider.interface';
import { UploadAttachmentDto } from './dto/upload-attachment.dto';
import { AttachmentCategory } from '@prisma/client';
import { RoleCode } from '@medinexa/types';
import * as fs from 'fs';
import * as path from 'path';
import * as net from 'net';

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/dicom',
  'image/dicom',
];

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

@Injectable()
export class AttachmentService {
  private readonly logger = new Logger(AttachmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER_TOKEN) private readonly storageProvider: IStorageProvider,
  ) {}

  private sanitizeFileName(rawName: string): string {
    const base = path.basename(rawName || 'document.bin');
    return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'document.bin';
  }

  private validateFileSignature(buffer: Buffer, mimeType: string, fileName: string) {
    if (!buffer || buffer.length < 4) {
      throw new BadRequestException('Uploaded file is empty or corrupted.');
    }

    // Reject Windows PE, ELF, Mach-O executables and active web script headers
    const headHex = buffer.subarray(0, 4).toString('hex').toLowerCase();
    const headAscii = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
    if (
      buffer[0] === 0x4d && buffer[1] === 0x5a || // MZ (PE/EXE/DLL)
      headHex === '7f454c46' || // ELF
      headAscii.startsWith('<svg') ||
      headAscii.startsWith('<html') ||
      headAscii.startsWith('<!doctype html') ||
      headAscii.includes('<script')
    ) {
      throw new BadRequestException('Executable or active script payloads are strictly prohibited.');
    }

    const ext = path.extname(fileName).toLowerCase();
    const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isGif =
      buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.subarray(0, 6).toString('ascii') === 'GIF89a';
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const isDicom =
      buffer.length >= 132 && buffer.subarray(128, 132).toString('ascii') === 'DICM';

    if (mimeType === 'application/pdf') {
      if (!isPdf || ext !== '.pdf') {
        throw new BadRequestException('File signature does not match PDF format.');
      }
      return;
    }
    if (mimeType === 'image/jpeg') {
      if (!isJpeg || (ext !== '.jpg' && ext !== '.jpeg')) {
        throw new BadRequestException('File signature does not match JPEG format.');
      }
      return;
    }
    if (mimeType === 'image/png') {
      if (!isPng || ext !== '.png') {
        throw new BadRequestException('File signature does not match PNG format.');
      }
      return;
    }
    if (mimeType === 'image/webp') {
      if (!isWebp || ext !== '.webp') {
        throw new BadRequestException('File signature does not match WEBP format.');
      }
      return;
    }
    if (mimeType === 'image/gif') {
      if (!isGif || ext !== '.gif') {
        throw new BadRequestException('File signature does not match GIF format.');
      }
      return;
    }
    if (mimeType === 'application/dicom' || mimeType === 'image/dicom' || ext === '.dcm') {
      if (!isDicom || ext !== '.dcm') {
        throw new BadRequestException('File signature does not match valid DICOM Part 10 (DICM) format.');
      }
      return;
    }

    throw new BadRequestException(`Unsupported or mismatched file format '${mimeType}'.`);
  }

  private async scanWithClamAv(buffer: Buffer, host: string, port: number): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port }, () => {
        socket.write('zINSTREAM\0');
        const chunkSize = 64 * 1024;
        for (let offset = 0; offset < buffer.length; offset += chunkSize) {
          const chunk = buffer.subarray(offset, offset + chunkSize);
          const lenBuf = Buffer.alloc(4);
          lenBuf.writeUInt32BE(chunk.length, 0);
          socket.write(lenBuf);
          socket.write(chunk);
        }
        const zeroLen = Buffer.alloc(4);
        zeroLen.writeUInt32BE(0, 0);
        socket.write(zeroLen);
      });

      let response = '';
      socket.setTimeout(10000);
      socket.on('data', (d) => {
        response += d.toString('utf8');
      });
      socket.on('end', () => {
        if (response.includes('FOUND')) {
          resolve(false);
        } else if (response.includes('OK')) {
          resolve(true);
        } else {
          reject(new Error(`Unexpected ClamAV response: ${response.trim()}`));
        }
      });
      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error('ClamAV scan timed out'));
      });
      socket.on('error', (err) => reject(err));
    });
  }

  private async evaluateMalwareScanPolicy(
    buffer: Buffer,
    fileName: string,
  ): Promise<{ scanStatus: 'CLEAN' | 'QUARANTINED' | 'REJECTED'; scanEngine: string; scanError?: string }> {
    const httpScannerUrl = process.env.MALWARE_SCANNER_URL?.trim();
    const clamHost = process.env.CLAMAV_HOST?.trim();
    const clamPort = Number(process.env.CLAMAV_PORT || 3310);

    if (!httpScannerUrl && !clamHost) {
      if (process.env.REQUIRE_MALWARE_SCAN === 'true') {
        throw new BadRequestException('Malware scanning is required but no scanner is configured.');
      }
      this.logger.warn(`[ATTACHMENT SECURITY] No external AV scanner configured; ${fileName} stored as QUARANTINED.`);
      return { scanStatus: 'QUARANTINED', scanEngine: 'NONE' };
    }

    try {
      if (httpScannerUrl) {
        const res = await fetch(httpScannerUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName, contentBase64: buffer.toString('base64') }),
        });
        if (!res.ok) {
          throw new Error(`Scanner HTTP ${res.status}`);
        }
        const scanJson: any = await res.json();
        if (scanJson?.infected === true || scanJson?.clean === false) {
          throw new BadRequestException('Upload rejected: malware detected by antivirus scanner.');
        }
        return { scanStatus: 'CLEAN', scanEngine: 'HTTP_AV' };
      }

      if (clamHost) {
        const isClean = await this.scanWithClamAv(buffer, clamHost, clamPort);
        if (!isClean) {
          throw new BadRequestException('Upload rejected: malware detected by ClamAV scanner.');
        }
        return { scanStatus: 'CLEAN', scanEngine: 'CLAMAV' };
      }
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;
      if (process.env.REQUIRE_MALWARE_SCAN === 'true') {
        throw new BadRequestException(`Malware scan failed: ${err?.message || 'Scanner unavailable'}`);
      }
      this.logger.warn(`[ATTACHMENT SECURITY] AV scanner unreachable; file placed in QUARANTINED state.`);
      return { scanStatus: 'QUARANTINED', scanEngine: clamHost ? 'CLAMAV' : 'HTTP_AV', scanError: err?.message || 'Scanner unavailable' };
    }

    return { scanStatus: 'QUARANTINED', scanEngine: 'NONE' };
  }

  async uploadAttachment(
    file: any,
    dto: UploadAttachmentDto,
    user: any,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('No file provided for upload.');
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(`File size exceeds 25MB limit. (File size: ${(file.size / 1024 / 1024).toFixed(2)} MB)`);
    }

    const safeOriginalName = this.sanitizeFileName(file.originalname);
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype) && path.extname(safeOriginalName).toLowerCase() !== '.dcm') {
      throw new BadRequestException(`Unsupported file MIME type '${file.mimetype}'. Allowed: PDF, JPG, PNG, WEBP, GIF, DICOM.`);
    }

    this.validateFileSignature(file.buffer, file.mimetype, safeOriginalName);
    const scanOutcome = await this.evaluateMalwareScanPolicy(file.buffer, safeOriginalName);

    const patient = await this.prisma.patientProfile.findUnique({
      where: { id: dto.patientId },
      include: { user: { select: { id: true, facilityId: true } } },
    });
    if (!patient) {
      throw new NotFoundException(`Patient #${dto.patientId} not found.`);
    }

    const userRole = (user.roleCode || user.role?.code || user.role || '').toString().toUpperCase();
    const isSuperAdmin = userRole === RoleCode.MEDINEXA_ADMIN || userRole === 'SUPER_ADMIN';
    const callerUserId = user.id || user.userId;

    if (userRole === RoleCode.PATIENT || userRole === 'GUARDIAN') {
      if (patient.userId !== callerUserId) {
        throw new ForbiddenException('Access denied: Patients may only upload documents to their own profile.');
      }
    }

    let facilityId = user.facilityId || user.doctorProfile?.facilityId || user.facility?.id;
    if (!facilityId) {
      facilityId = patient.user?.facilityId;
    }

    if (!facilityId) {
      throw new ForbiddenException('Facility context is required for clinical file uploads.');
    }

    if (!isSuperAdmin && userRole !== RoleCode.PATIENT && userRole !== 'GUARDIAN') {
      let hasFacilityAccess = patient.user?.facilityId === facilityId;
      if (!hasFacilityAccess && (this.prisma as any).appointment?.findFirst) {
        const appt = await (this.prisma as any).appointment.findFirst({
          where: { patientId: patient.id, facilityId },
          select: { id: true },
        });
        hasFacilityAccess = Boolean(appt);
      }
      if (!hasFacilityAccess && (this.prisma as any).admission?.findFirst) {
        const adm = await (this.prisma as any).admission.findFirst({
          where: { patientId: patient.id, facilityId },
          select: { id: true },
        });
        hasFacilityAccess = Boolean(adm);
      }
      if (!hasFacilityAccess) {
        throw new ForbiddenException('Cross-facility attachment upload denied.');
      }
    }

    // Verify encounterId / admissionId ownership before uploading to object storage
    if (dto.encounterId && (this.prisma as any).clinicalEncounter?.findUnique) {
      const enc = await (this.prisma as any).clinicalEncounter.findUnique({
        where: { id: dto.encounterId },
        select: { id: true, patientId: true, facilityId: true },
      });
      if (!enc || enc.patientId !== dto.patientId || (enc.facilityId && enc.facilityId !== facilityId)) {
        throw new ForbiddenException('Access denied: Encounter does not belong to the specified patient and facility.');
      }
    }

    if (dto.admissionId && (this.prisma as any).admission?.findUnique) {
      const adm = await (this.prisma as any).admission.findUnique({
        where: { id: dto.admissionId },
        select: { id: true, patientId: true, facilityId: true },
      });
      if (!adm || adm.patientId !== dto.patientId || (adm.facilityId && adm.facilityId !== facilityId)) {
        throw new ForbiddenException('Access denied: Admission does not belong to the specified patient and facility.');
      }
    }

    const storageResult = await this.storageProvider.uploadFile(
      file.buffer,
      safeOriginalName,
      file.mimetype,
      {
        facilityId: facilityId!,
        patientId: dto.patientId,
        category: dto.category,
      },
    );

    const category = (dto.category as AttachmentCategory) || AttachmentCategory.GENERAL_DOCUMENT;
    const defaultRetentionYears = Number(process.env.MEDICAL_RECORD_RETENTION_YEARS || 7);
    const retentionUntil = new Date(Date.now() + defaultRetentionYears * 365 * 86400000);

    let attachment: any;
    try {
      attachment = await this.prisma.fileAttachment.create({
        data: {
          fileName: safeOriginalName,
          mimeType: file.mimetype,
          fileSize: file.size,
          storageKey: storageResult.storageKey,
          publicUrl: null, // Never persist unauthenticated public URLs for medical documents
          checksum: storageResult.checksum,
          category,
          patientId: dto.patientId,
          facilityId: facilityId!,
          uploadedById: user.id || user.userId,
          encounterId: dto.encounterId,
          admissionId: dto.admissionId,
          scanStatus: scanOutcome.scanStatus,
          scannedAt: scanOutcome.scanStatus === 'CLEAN' ? new Date() : null,
          scanEngine: scanOutcome.scanEngine,
          scanError: scanOutcome.scanError || null,
          retentionUntil,
          legalHold: false,
        },
        include: {
          patient: { include: { user: { select: { firstName: true, lastName: true } } } },
          uploadedBy: { select: { firstName: true, lastName: true, role: { select: { code: true } } } },
          facility: { select: { name: true, code: true } },
        },
      });
    } catch (dbErr) {
      // Orphan storage cleanup if database record creation fails
      await this.storageProvider.deleteFile(storageResult.storageKey).catch(() => undefined);
      throw dbErr;
    }

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'UPLOAD',
        userId: user.id || user.userId,
        userRole: user.roleCode || user.role?.code || 'STAFF',
        facilityId: facilityId!,
      },
    });

    this.logger.log(`[ATTACHMENT UPLOAD] Saved #${attachment.id} (status=${scanOutcome.scanStatus}) for patient ${dto.patientId}`);
    return attachment;
  }

  async getAttachments(user: any, category?: string, patientId?: string) {
    const roleCode = user.roleCode || user.role?.code;
    const userFacilityId = user.facilityId || user.doctorProfile?.facilityId || user.facility?.id;

    const where: any = {};

    if (roleCode === RoleCode.PATIENT) {
      const patientProfile = await this.prisma.patientProfile.findUnique({
        where: { userId: user.id || user.userId },
      });
      if (!patientProfile) return [];
      if (patientId && patientId !== patientProfile.id) {
        throw new ForbiddenException('Access denied: You cannot view documents belonging to another patient.');
      }
      where.patientId = patientProfile.id;
    } else {
      if (roleCode !== RoleCode.MEDINEXA_ADMIN && roleCode !== RoleCode.SUPER_ADMIN && userFacilityId) {
        where.facilityId = userFacilityId;
      }
      if (patientId) where.patientId = patientId;
    }

    if (category) where.category = category as any;

    return this.prisma.fileAttachment.findMany({
      where,
      include: {
        patient: { include: { user: { select: { firstName: true, lastName: true } } } },
        uploadedBy: { select: { firstName: true, lastName: true, role: { select: { code: true } } } },
        facility: { select: { name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPatientAttachments(patientId: string, user: any) {
    return this.getAttachments(user, undefined, patientId);
  }

  async getAttachmentById(id: string, user: any) {
    const attachment = await this.prisma.fileAttachment.findUnique({
      where: { id },
      include: {
        patient: { include: { user: { select: { firstName: true, lastName: true } } } },
        uploadedBy: { select: { firstName: true, lastName: true, role: { select: { code: true } } } },
        facility: { select: { name: true, code: true } },
      },
    });

    if (!attachment) {
      throw new NotFoundException(`File attachment with ID '${id}' not found.`);
    }

    const roleCode = user.roleCode || user.role?.code;
    const userFacilityId = user.facilityId || user.doctorProfile?.facilityId || user.facility?.id;

    if (roleCode === RoleCode.PATIENT) {
      const patientProfile = await this.prisma.patientProfile.findUnique({
        where: { userId: user.id || user.userId },
      });
      if (!patientProfile || attachment.patientId !== patientProfile.id) {
        throw new ForbiddenException('Access denied: You can only view your own documents.');
      }
    } else if (roleCode !== RoleCode.MEDINEXA_ADMIN && roleCode !== RoleCode.SUPER_ADMIN && userFacilityId && attachment.facilityId !== userFacilityId) {
      throw new ForbiddenException('Access denied: Document belongs to a different hospital facility.');
    }

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'VIEW',
        userId: user.id || user.userId,
        userRole: roleCode || 'STAFF',
        facilityId: attachment.facilityId,
      },
    });

    return attachment;
  }

  private assertCleanScanForDownload(attachment: any) {
    if (attachment.scanStatus && attachment.scanStatus !== 'CLEAN') {
      throw new ForbiddenException(
        `Access blocked: File is in '${attachment.scanStatus}' quarantine state and cannot be downloaded until malware scanning completes cleanly.`,
      );
    }
  }

  async getFileStream(id: string, user: any) {
    const attachment = await this.getAttachmentById(id, user);
    this.assertCleanScanForDownload(attachment);
    const buffer = await this.storageProvider.getFileBuffer(attachment.storageKey);

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'DOWNLOAD',
        userId: user.id || user.userId,
        userRole: user.roleCode || user.role?.code || 'STAFF',
        facilityId: attachment.facilityId,
      },
    });

    return {
      buffer,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
    };
  }

  async deleteAttachment(id: string, user: any) {
    const attachment = await this.getAttachmentById(id, user);

    if ((attachment as any).legalHold) {
      throw new ForbiddenException('Deletion blocked: This medical document is under an active legal hold.');
    }

    const roleCode = user.roleCode || user.role?.code;
    if (roleCode === RoleCode.PATIENT && attachment.uploadedById !== (user.id || user.userId)) {
      throw new ForbiddenException('Access denied: Patients can only delete documents they uploaded themselves.');
    }

    await this.storageProvider.deleteFile(attachment.storageKey);

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'DELETE',
        userId: user.id || user.userId,
        userRole: user.roleCode || user.role?.code || 'STAFF',
        facilityId: attachment.facilityId,
      },
    });

    await this.prisma.fileAttachment.delete({
      where: { id },
    });

    return { success: true, message: `Attachment #${id} deleted successfully.` };
  }

  async getSignedDownloadUrl(id: string, user: any, expiresInSeconds = 300) {
    const attachment = await this.getAttachmentById(id, user);
    this.assertCleanScanForDownload(attachment);
    const boundedTtl = Math.min(Math.max(Number(expiresInSeconds) || 300, 30), 900);
    if (!this.storageProvider.getSignedDownloadUrl) {
      throw new BadRequestException('Signed URLs are not supported by the current storage provider.');
    }
    const signedUrl = await this.storageProvider.getSignedDownloadUrl(attachment.storageKey, boundedTtl);

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'SIGNED_URL_GENERATED',
        userId: user.id || user.userId,
        userRole: user.roleCode || user.role?.code || 'STAFF',
        facilityId: attachment.facilityId,
      },
    });

    return {
      signedUrl,
      expiresInSeconds: boundedTtl,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
    };
  }

  async setLegalHold(id: string, legalHold: boolean, reason: string, user: any) {
    const roleCode = (user.roleCode || user.role?.code || '').toUpperCase();
    if (![RoleCode.HOSPITAL_ADMIN, RoleCode.MEDINEXA_ADMIN, RoleCode.SUPER_ADMIN].includes(roleCode as RoleCode)) {
      throw new ForbiddenException('Only Hospital or Platform Administrators may manage legal holds.');
    }
    if (legalHold && (!reason || reason.trim().length < 5)) {
      throw new BadRequestException('A valid legal hold reason is required.');
    }
    const attachment = await this.getAttachmentById(id, user);
    return this.prisma.fileAttachment.update({
      where: { id: attachment.id },
      data: {
        legalHold,
        legalHoldReason: legalHold ? reason.trim() : null,
      },
    });
  }

  async breakGlassAccess(id: string, justification: string, user: any) {
    const roleCode = (user.roleCode || user.role?.code || '').toUpperCase();
    if (![RoleCode.DOCTOR, RoleCode.NURSE, RoleCode.HOSPITAL_ADMIN, RoleCode.MEDINEXA_ADMIN].includes(roleCode as RoleCode)) {
      throw new ForbiddenException('Break-glass emergency access is restricted to authorized clinicians and administrators.');
    }
    if (!justification || justification.trim().length < 10) {
      throw new BadRequestException('Break-glass access requires an explicit clinical justification (min 10 characters).');
    }
    const attachment = await this.prisma.fileAttachment.findUnique({ where: { id } });
    if (!attachment) {
      throw new NotFoundException(`File attachment with ID '${id}' not found.`);
    }
    this.assertCleanScanForDownload(attachment);

    await this.prisma.attachmentAudit.create({
      data: {
        attachmentId: attachment.id,
        action: 'BREAK_GLASS_ACCESS',
        userId: user.id || user.userId,
        userRole: roleCode,
        facilityId: attachment.facilityId,
      },
    });

    await (this.prisma as any).auditEvent
      ?.create?.({
        data: {
          userId: user.id || user.userId,
          role: roleCode,
          facilityId: attachment.facilityId,
          action: 'BREAK_GLASS_PHI_ACCESS',
          resource: `ATTACHMENT/${attachment.id}`,
          details: JSON.stringify({ patientId: attachment.patientId, justification: justification.trim() }),
        },
      })
      .catch(() => null);

    return {
      authorized: true,
      attachmentId: attachment.id,
      patientId: attachment.patientId,
      scanStatus: (attachment as any).scanStatus || 'CLEAN',
      breakGlassAudited: true,
    };
  }

  /**
   * Safe, non-destructive migration helper for existing local files to Cloudflare R2
   */
  async migrateLocalStorageToR2(): Promise<{
    scanned: number;
    migrated: number;
    skipped: number;
    errors: string[];
  }> {
    const localAttachments = await this.prisma.fileAttachment.findMany({
      where: {
        storageKey: { startsWith: 'att_' },
      },
    });

    let migrated = 0;
    let skipped = 0;
    const errors: string[] = [];

    const uploadsDir = path.join(process.cwd(), 'uploads', 'attachments');

    for (const att of localAttachments) {
      try {
        const localPath = path.join(uploadsDir, att.storageKey);
        if (!fs.existsSync(localPath)) {
          skipped++;
          continue;
        }

        const buffer = await fs.promises.readFile(localPath);
        const uploadResult = await this.storageProvider.uploadFile(
          buffer,
          att.fileName,
          att.mimeType,
          {
            facilityId: att.facilityId,
            patientId: att.patientId,
            category: att.category,
          },
        );

        if (this.storageProvider.checkFileExists) {
          const exists = await this.storageProvider.checkFileExists(uploadResult.storageKey);
          if (!exists) {
            throw new Error(`Upload verification check failed for ${uploadResult.storageKey}`);
          }
        }

        await this.prisma.fileAttachment.update({
          where: { id: att.id },
          data: {
            storageKey: uploadResult.storageKey,
            publicUrl: null,
            checksum: uploadResult.checksum,
          },
        });

        migrated++;
        this.logger.log(`[STORAGE MIGRATION] Migrated #${att.id} (${att.fileName}) -> ${uploadResult.storageKey}`);
        // NOTE: Source file is preserved non-destructively
      } catch (err: any) {
        errors.push(`Attachment #${att.id}: ${err.message}`);
        this.logger.error(`[STORAGE MIGRATION ERROR] Failed for #${att.id}: ${err.message}`);
      }
    }

    return {
      scanned: localAttachments.length,
      migrated,
      skipped,
      errors,
    };
  }
}
