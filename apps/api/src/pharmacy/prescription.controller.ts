import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { PharmacyService } from './pharmacy.service';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(
  RoleCode.DOCTOR,
  RoleCode.PHARMACY_STAFF,
  RoleCode.PHARMACIST,
  RoleCode.PATIENT,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(
  PERMISSIONS.CLINICAL_PRESCRIPTION_CREATE,
  PERMISSIONS.PHARMACY_PRESCRIPTIONS_READ,
  PERMISSIONS.PATIENT_PRESCRIPTIONS_READ,
)
export class PrescriptionController {
  constructor(private readonly pharmacyService: PharmacyService) {}

  @UseGuards(JwtAuthGuard)
  @Post('prescriptions')
  async createPrescription(@Body() dto: CreatePrescriptionDto, @Req() req: any) {
    return this.pharmacyService.createPrescription(dto, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('prescriptions/:id/issue')
  async issuePrescription(@Param('id') id: string, @Req() req: any) {
    return this.pharmacyService.issuePrescription(id, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('prescriptions')
  async getPrescriptions(@Query('facilityId') facilityId: string, @Req() req: any) {
    return this.pharmacyService.getPrescriptions(req.user, facilityId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('prescriptions/:id')
  async getPrescriptionById(@Param('id') id: string, @Req() req: any) {
    return this.pharmacyService.getPrescriptionById(id, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('encounters/:id/prescriptions')
  async getEncounterPrescriptions(@Param('id') encounterId: string, @Req() req: any) {
    return this.pharmacyService.getEncounterPrescriptions(encounterId, req.user);
  }
}
