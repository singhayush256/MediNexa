import {
  Controller,
  Get,
  Post,
  Patch,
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
import { SupportService, CreateSupportTicketDto, TicketMessageDto } from './support.service';

@Controller('support')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(
  RoleCode.PATIENT,
  RoleCode.DOCTOR,
  RoleCode.NURSE,
  RoleCode.RECEPTIONIST,
  RoleCode.PHARMACY_STAFF,
  RoleCode.LAB_STAFF,
  RoleCode.BILLING_STAFF,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(PERMISSIONS.SUPPORT_MANAGE, PERMISSIONS.NOTIFICATIONS_READ)
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post('tickets')
  async createTicket(@Body() dto: CreateSupportTicketDto, @Req() req: any) {
    return this.supportService.createTicket(dto, req.user);
  }

  @Get('tickets')
  async getTickets(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.supportService.getTickets(req.user, facilityId);
  }

  @Get('tickets/:id')
  async getTicketById(@Param('id') id: string, @Req() req: any) {
    return this.supportService.getTicketById(id, req.user);
  }

  @Post('tickets/:id/messages')
  async addMessage(
    @Param('id') id: string,
    @Body() dto: TicketMessageDto,
    @Req() req: any,
  ) {
    return this.supportService.addMessage(id, dto, req.user);
  }

  @Patch('tickets/:id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED',
    @Req() req: any,
  ) {
    return this.supportService.updateStatus(id, status, req.user);
  }

  @Get('knowledge-base')
  async getKnowledgeBase() {
    return this.supportService.getKnowledgeBase();
  }
}
