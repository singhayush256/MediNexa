import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
  Ip,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';
import { AiService } from './ai.service';
import { RunAiAnalysisDto } from './dto/run-ai-analysis.dto';
import { AiQueryDto } from './dto/ai-query.dto';
import { ChatMessageDto } from './dto/chat-message.dto';

@Controller('ai')
@UseGuards(RolesGuard, PermissionGuard)
@Roles(
  RoleCode.PATIENT,
  RoleCode.DOCTOR,
  RoleCode.NURSE,
  RoleCode.WARD_MANAGER,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.EXECUTIVE,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(PERMISSIONS.AI_ANALYTICS_READ, PERMISSIONS.AI_PREDICTIONS_READ, PERMISSIONS.PATIENT_PORTAL_READ)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Post('chat')
  async chat(@Body() dto: ChatMessageDto, @Req() req: any, @Ip() ip: string) {
    return this.aiService.chat(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Post('query')
  async queryAi(@Body() dto: AiQueryDto, @Req() req: any, @Ip() ip: string) {
    return this.aiService.queryAi(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Post('run-analysis')
  async runAnalysis(@Body() dto: RunAiAnalysisDto, @Req() req: any, @Ip() ip: string) {
    return this.aiService.runAnalysis(dto, req.user, ip);
  }

  @UseGuards(JwtAuthGuard)
  @Get('alerts')
  async getAlerts(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.aiService.getAlerts(req.user, facilityId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('patient-risk/:patientId')
  async getPatientRisk(@Param('patientId') patientId: string, @Req() req: any) {
    return this.aiService.getPatientRisk(patientId, req.user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('predictive-health/:patientId')
  async getPredictiveHealth(@Param('patientId') patientId: string, @Req() req: any) {
    return this.aiService.getPredictiveHealth(patientId, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('predictions')
  async getPredictions(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.aiService.getPredictions(req.user, facilityId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('recommendations/:patientId')
  async getRecommendations(@Param('patientId') patientId: string, @Req() req: any) {
    return this.aiService.getRecommendations(patientId, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dashboard')
  async getDashboardMetrics(@Req() req: any) {
    return this.aiService.getDashboardMetrics(req.user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('occupancy-forecast')
  async getOccupancyForecast(
    @Query('facilityId') facilityId?: string,
    @Req() req?: any,
  ) {
    return this.aiService.getOccupancyForecast(facilityId, req?.user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('occupancy-alerts')
  async getOccupancyAlerts(
    @Query('facilityId') facilityId?: string,
    @Req() req?: any,
  ) {
    return this.aiService.getOccupancyAlerts(facilityId, req?.user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('health')
  async getHealth(@Req() req: any) {
    return this.aiService.getHealthStatus(req.user);
  }
}
