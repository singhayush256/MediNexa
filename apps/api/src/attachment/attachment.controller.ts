import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { AttachmentService } from './attachment.service';
import { UploadAttachmentDto } from './dto/upload-attachment.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(
  RoleCode.PATIENT,
  RoleCode.DOCTOR,
  RoleCode.NURSE,
  RoleCode.LAB_STAFF,
  RoleCode.RADIOLOGIST,
  RoleCode.RECEPTIONIST,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(
  PERMISSIONS.PATIENT_RECORDS_READ,
  PERMISSIONS.CLINICAL_RECORDS_READ,
  PERMISSIONS.LAB_ORDER_READ,
)
export class AttachmentController {
  constructor(private readonly attachmentService: AttachmentService) {}

  @Post('attachments/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  async uploadAttachment(
    @UploadedFile() file: any,
    @Body() dto: UploadAttachmentDto,
    @Req() req: any,
  ) {
    return this.attachmentService.uploadAttachment(file, dto, req.user);
  }

  @Get('attachments')
  async getAttachments(
    @Req() req: any,
    @Query('category') category?: string,
    @Query('patientId') patientId?: string,
  ) {
    return this.attachmentService.getAttachments(req.user, category, patientId);
  }

  @Get('patients/:id/attachments')
  async getPatientAttachments(
    @Param('id') patientId: string,
    @Req() req: any,
  ) {
    return this.attachmentService.getPatientAttachments(patientId, req.user);
  }

  @Get('attachments/:id')
  async getAttachmentById(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.attachmentService.getAttachmentById(id, req.user);
  }

  @Get('attachments/:id/download')
  async downloadAttachment(
    @Param('id') id: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const fileStream = await this.attachmentService.getFileStream(id, req.user);
    const safeFileName = (fileStream.fileName || 'attachment')
      .replace(/[\r\n"\\/]/g, '_')
      .slice(0, 180);
    res.setHeader('Content-Type', fileStream.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(fileStream.buffer);
  }

  @Get('attachments/:id/signed-url')
  async getSignedUrl(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.attachmentService.getSignedDownloadUrl(id, req.user);
  }

  @Delete('attachments/:id')
  async deleteAttachment(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.attachmentService.deleteAttachment(id, req.user);
  }
}
