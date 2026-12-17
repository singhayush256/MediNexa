import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { EmergencyVisitStatus } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { EmergencyService } from './emergency.service';
import { CreateEmergencyVisitDto } from './dto/create-emergency-visit.dto';
import { CreateTriageAssessmentDto } from './dto/create-triage-assessment.dto';
import { UpdateEmergencyVisitDto } from './dto/update-emergency-visit.dto';
import { OneClickSosDto } from './dto/one-click-sos.dto';

@Controller('emergency')
@UseGuards(RolesGuard, PermissionGuard)
@Roles(
  RoleCode.PATIENT,
  RoleCode.DOCTOR,
  RoleCode.NURSE,
  RoleCode.EMERGENCY_STAFF,
  RoleCode.EMS_OPERATOR,
  RoleCode.AMBULANCE_DRIVER,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(PERMISSIONS.EMERGENCY_DASHBOARD_READ, PERMISSIONS.PATIENT_PORTAL_READ)
export class EmergencyController {
  constructor(private readonly emergencyService: EmergencyService) {}

  @Public()
  @Get('nearest-critical-beds')
  async getNearestCriticalBeds(
    @Query('latitude') latitude?: number,
    @Query('longitude') longitude?: number,
    @Query('bedType') bedType?: string,
    @Query('radiusKm') radiusKm?: number,
  ) {
    return this.emergencyService.findNearestCriticalBeds({
      latitude,
      longitude,
      bedType,
      radiusKm,
    });
  }

  @Post('one-click-sos')
  async triggerOneClickSos(@Body() dto: OneClickSosDto, @Req() req: any) {
    return this.emergencyService.triggerOneClickSos(dto, req?.user);
  }

  @Get('status/:ref')
  async getEmergencyRequestStatus(@Param('ref') ref: string) {
    return this.emergencyService.getEmergencyRequestStatus(ref);
  }

  @UseGuards(JwtAuthGuard)
  @Get('requests')
  async getAllEmergencyRequests(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.emergencyService.getAllEmergencyRequests(req.user, facilityId);
  }

  @Get('tracking/:dispatchId')
  async getAmbulanceTracking(@Param('dispatchId') dispatchId: string) {
    return this.emergencyService.getLiveAmbulanceTracking(dispatchId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('visit')
  async createVisit(@Body() dto: CreateEmergencyVisitDto, @Req() req: any) {
    return this.emergencyService.createVisit(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('triage')
  async createTriageAssessment(
    @Body() dto: CreateTriageAssessmentDto,
    @Req() req: any,
  ) {
    return this.emergencyService.createTriageAssessment(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('queue')
  async getEmergencyQueue(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.emergencyService.getEmergencyQueue(req.user, facilityId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('analytics')
  async getAnalytics(@Req() req: any) {
    return this.emergencyService.getAnalytics(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/start-treatment')
  async startTreatment(
    @Param('id') id: string,
    @Body() dto: UpdateEmergencyVisitDto,
    @Req() req: any,
  ) {
    return this.emergencyService.updateVisitStatus(
      id,
      EmergencyVisitStatus.IN_TREATMENT,
      dto,
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/admit')
  async admitPatient(
    @Param('id') id: string,
    @Body() dto: UpdateEmergencyVisitDto,
    @Req() req: any,
  ) {
    return this.emergencyService.updateVisitStatus(
      id,
      EmergencyVisitStatus.ADMITTED,
      dto,
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/discharge')
  async dischargePatient(
    @Param('id') id: string,
    @Body() dto: UpdateEmergencyVisitDto,
    @Req() req: any,
  ) {
    return this.emergencyService.updateVisitStatus(
      id,
      EmergencyVisitStatus.DISCHARGED,
      dto,
      req.user,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/transfer')
  async transferPatient(
    @Param('id') id: string,
    @Body() dto: UpdateEmergencyVisitDto,
    @Req() req: any,
  ) {
    return this.emergencyService.updateVisitStatus(
      id,
      EmergencyVisitStatus.TRANSFERRED,
      dto,
      req.user,
    );
  }
}
