import { Controller, Get, Post, Body, Param, Query, HttpCode, HttpStatus, UseGuards, Req } from '@nestjs/common';
import { RateLimiterGuard } from '../common/guards/rate-limiter.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RoleCode } from '@medinexa/types';
import { PublicService } from './public.service';
import { OrganizationService } from '../organization/organization.service';
import { PublicDoctorQueryDto } from './dto/public-doctor-query.dto';
import { SendOtpDto } from './dto/send-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { CreateGuestBookingDto } from './dto/guest-booking.dto';

@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly organizationService: OrganizationService,
  ) {}

  @Get('nearby-hospitals')
  async getNearbyHospitals(
    @Query('latitude') latitude?: number,
    @Query('longitude') longitude?: number,
    @Query('radiusKm') radiusKm?: number,
    @Query('bedType') bedType?: string,
    @Query('minAvailableBeds') minAvailableBeds?: number,
    @Query('search') search?: string,
  ) {
    return this.organizationService.findNearbyHospitals({
      latitude,
      longitude,
      radiusKm,
      bedType,
      minAvailableBeds,
      search,
    });
  }

  @Get('doctors')
  async getPublicDoctors(@Query() query: PublicDoctorQueryDto) {
    return this.publicService.getPublicDoctors(query);
  }

  @Get('doctors/:id')
  async getPublicDoctorById(
    @Param('id') id: string,
    @Query('date') date?: string,
  ) {
    return this.publicService.getPublicDoctorById(id, date);
  }

  @Post('otp/send')
  async sendOtp(@Body() dto: SendOtpDto) {
    return this.publicService.sendOtp(dto);
  }

  @Post('otp/verify')
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.publicService.verifyOtp(dto);
  }

  @Post('appointments/book')
  async bookGuestAppointment(@Body() dto: CreateGuestBookingDto) {
    return this.publicService.bookGuestAppointment(dto);
  }

  @Post('demo-enquiry')
  @UseGuards(RateLimiterGuard)
  @HttpCode(HttpStatus.CREATED)
  async submitDemoEnquiry(
    @Body()
    dto: {
      fullName: string;
      workEmail: string;
      organizationName: string;
      facilityType?: string;
      phone?: string;
      message?: string;
      consentAccepted: boolean;
      website?: string; // Honeypot spam trap
    },
  ) {
    return this.publicService.submitDemoEnquiry(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.MEDINEXA_ADMIN, RoleCode.SUPER_ADMIN)
  @Get('demo-enquiries')
  async getDemoEnquiries(@Req() req: any) {
    return this.publicService.getDemoEnquiries(req.user);
  }
}
