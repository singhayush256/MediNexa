import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { RevenueCycleService } from './revenue-cycle.service';
import { CreateInsuranceProviderDto } from './dto/create-provider.dto';
import { CreatePatientPolicyDto } from './dto/create-policy.dto';
import { CreateInsuranceClaimDto } from './dto/create-claim.dto';
import { ApproveClaimDto } from './dto/approve-claim.dto';
import { RejectClaimDto } from './dto/reject-claim.dto';
import { ClaimPaymentDto } from './dto/claim-payment.dto';

@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(
  RoleCode.BILLING_STAFF,
  RoleCode.INSURANCE_COORDINATOR,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.EXECUTIVE,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(PERMISSIONS.INSURANCE_CLAIMS_MANAGE)
@Controller('claims')
export class ClaimsLegacyController {
  constructor(private readonly revenueCycleService: RevenueCycleService) {}

  @Post('providers')
  async createProvider(@Body() dto: CreateInsuranceProviderDto, @Req() req: any) {
    return this.revenueCycleService.createProvider(dto, req.user);
  }

  @Get('providers')
  async getProviders() {
    return this.revenueCycleService.getProviders();
  }

  @Post('policies')
  async createPolicy(@Body() dto: CreatePatientPolicyDto, @Req() req: any) {
    return this.revenueCycleService.createPolicy(dto, req.user);
  }

  @Get('policies/:patientId')
  async getPatientPolicies(@Param('patientId') patientId: string, @Req() req: any) {
    return this.revenueCycleService.getPatientPolicies(patientId, req.user);
  }

  @Get('analytics')
  async getAnalytics(@Query('facilityId') facilityId: string, @Req() req: any) {
    return this.revenueCycleService.getAnalytics(facilityId, req.user);
  }

  @Post('create')
  async createClaim(@Body() dto: CreateInsuranceClaimDto, @Req() req: any) {
    return this.revenueCycleService.createClaim(dto, req.user);
  }

  @Get()
  async getClaims(@Query() query: any, @Req() req: any) {
    return this.revenueCycleService.getClaims(query, req.user);
  }

  @Get(':id')
  async getClaimById(@Param('id') id: string, @Req() req: any) {
    return this.revenueCycleService.getClaimById(id, req.user);
  }

  @Patch(':id/submit')
  async submitClaim(@Param('id') id: string, @Req() req: any) {
    return this.revenueCycleService.submitClaim(id, req.user);
  }

  @Patch(':id/approve')
  async approveClaim(@Param('id') id: string, @Body() dto: ApproveClaimDto, @Req() req: any) {
    return this.revenueCycleService.approveClaim(id, dto, req.user);
  }

  @Patch(':id/reject')
  async rejectClaim(@Param('id') id: string, @Body() dto: RejectClaimDto, @Req() req: any) {
    return this.revenueCycleService.rejectClaim(id, dto, req.user);
  }

  @Patch(':id/payment')
  async recordClaimPayment(@Param('id') id: string, @Body() dto: ClaimPaymentDto, @Req() req: any) {
    return this.revenueCycleService.recordClaimPayment(id, dto, req.user);
  }
}
