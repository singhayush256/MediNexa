import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { SearchService } from './search.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionGuard } from '../auth/guards/permission.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { RoleCode } from '@medinexa/types';
import { PERMISSIONS } from '@medinexa/validation';

@Controller('search')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionGuard)
@Roles(
  RoleCode.DOCTOR,
  RoleCode.NURSE,
  RoleCode.RECEPTIONIST,
  RoleCode.LAB_STAFF,
  RoleCode.PHARMACY_STAFF,
  RoleCode.BILLING_STAFF,
  RoleCode.WARD_MANAGER,
  RoleCode.HOSPITAL_ADMIN,
  RoleCode.EXECUTIVE,
  RoleCode.MEDINEXA_ADMIN,
)
@RequirePermissions(PERMISSIONS.DOCTOR_PATIENTS_READ, PERMISSIONS.ADMIN_DASHBOARD_READ)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  async globalSearch(
    @Query('q') query: string,
    @Query('category') category: string | undefined,
    @Request() req: any,
  ) {
    return this.searchService.globalSearch(query, category, req.user);
  }
}
