import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Req,
  Ip,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { ClinicalCopilotService } from './clinical-copilot.service';
import { GenerateSoapNoteDto } from './dto/generate-soap-note.dto';
import { GenerateDischargeSummaryDto } from './dto/generate-discharge-summary.dto';
import { RiskAnalysisDto } from './dto/risk-analysis.dto';

@Controller('copilot')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(RoleCode.DOCTOR, RoleCode.NURSE, RoleCode.HOSPITAL_ADMIN, RoleCode.MEDINEXA_ADMIN)
@RequirePermissions(PERMISSIONS.CLINICAL_COPILOT_USE)
export class ClinicalCopilotController {
  constructor(private readonly copilotService: ClinicalCopilotService) {}

  @UseGuards(JwtAuthGuard)
  @Post('generate-note')
  async generateSoapNote(@Body() dto: GenerateSoapNoteDto, @Req() req: any, @Ip() ip: string) {
    return this.copilotService.generateSoapNote(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Post('generate-discharge-summary')
  async generateDischargeSummary(@Body() dto: GenerateDischargeSummaryDto, @Req() req: any, @Ip() ip: string) {
    return this.copilotService.generateDischargeSummary(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Post('risk-analysis')
  async runRiskAnalysis(@Body() dto: RiskAnalysisDto, @Req() req: any, @Ip() ip: string) {
    return this.copilotService.runRiskAnalysis(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Get('history')
  async getHistory(@Req() req: any) {
    return this.copilotService.getHistory(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('analytics')
  async getAnalytics(@Req() req: any) {
    return this.copilotService.getAnalytics(req.user);
  }
}
