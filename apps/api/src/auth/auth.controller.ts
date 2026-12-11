import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  Res,
  HttpCode,
  HttpStatus,
  Logger,
  ForbiddenException,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import {
  VerifyTotpDto,
  RegisterVerifyTotpDto,
  SetupTotpVerifyDto,
  DisableTotpDto,
  AdminToggle2faDto,
} from './dto/totp.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { RoleCode } from '@medinexa/types';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) {}

  private setAuthCookies(res: any, result: any) {
    if (!res?.cookie || !result) return;
    const accessToken = result.accessToken || result.token;
    const refreshToken = result.refreshToken;
    if (!accessToken) return;

    const isProd = process.env.NODE_ENV === 'production';
    const baseOpts = {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax' as const,
      path: '/',
    };

    res.cookie('medinexa_access_token', accessToken, {
      ...baseOpts,
      maxAge: 15 * 60 * 1000,
    });

    if (refreshToken) {
      res.cookie('medinexa_refresh_token', refreshToken, {
        ...baseOpts,
        path: '/api/v1/auth',
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
    }

    res.cookie('medinexa_csrf', crypto.randomBytes(24).toString('hex'), {
      httpOnly: false,
      secure: isProd,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: any) {
    if (!res?.clearCookie) return;
    res.clearCookie('medinexa_access_token', { path: '/' });
    res.clearCookie('medinexa_refresh_token', { path: '/api/v1/auth' });
    res.clearCookie('medinexa_csrf', { path: '/' });
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: any) {
    this.logger.log(`POST /auth/register - role: ${dto.role || 'PATIENT'}`);
    const result = await this.authService.register(dto);
    this.setAuthCookies(res, result);
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: any) {
    this.logger.log(`POST /auth/login attempt`);
    const result = await this.authService.login(dto);
    if (!result.requires2fa) {
      this.setAuthCookies(res, result);
    }
    return result;
  }

  @Post('demo-switch')
  @HttpCode(HttpStatus.OK)
  async demoSwitch(@Body() body: { roleCode?: string; email?: string }) {
    this.logger.log(`POST /auth/demo-switch - roleCode: ${body?.roleCode}, email: ${body?.email}`);
    return this.authService.demoSwitch(body?.roleCode, body?.email);
  }

  // =========================================================================
  // Staff Invitation Verification & Acceptance Endpoints
  // =========================================================================

  @Get('invitations/verify')
  @HttpCode(HttpStatus.OK)
  async verifyInvitation(
    @Query('code') code?: string,
    @Query('token') token?: string,
  ) {
    this.logger.log(`GET /auth/invitations/verify - code: ${code || 'NONE'}, token: ${token ? 'PROVIDED' : 'NONE'}`);
    return this.authService.verifyStaffInvitation(code, token);
  }

  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  async acceptInvitation(
    @Body() dto: {
      code?: string;
      token?: string;
      password: string;
      confirmPassword?: string;
      phone?: string;
    },
  ) {
    this.logger.log(`POST /auth/invitations/accept - code: ${dto.code || 'NONE'}, token: ${dto.token ? 'PROVIDED' : 'NONE'}`);
    return this.authService.acceptStaffInvitation(dto);
  }

  // =========================================================================
  // Google Authenticator (TOTP) 2FA Endpoints
  // =========================================================================

  @Post('register-setup-totp')
  @HttpCode(HttpStatus.OK)
  async registerSetupTotp(@Body() dto: RegisterDto) {
    this.logger.log(`POST /auth/register-setup-totp - email: ${dto.email}`);
    return this.authService.registerInitiateTotp(dto);
  }

  @Post('register-verify-totp')
  @HttpCode(HttpStatus.CREATED)
  async registerVerifyTotp(@Body() dto: RegisterVerifyTotpDto, @Res({ passthrough: true }) res: any) {
    this.logger.log(`POST /auth/register-verify-totp - validating 6-digit TOTP code`);
    const result = await this.authService.registerVerifyTotp(dto);
    this.setAuthCookies(res, result);
    return result;
  }

  @Post('verify-totp')
  @HttpCode(HttpStatus.OK)
  async verifyTotp(@Body() dto: VerifyTotpDto, @Res({ passthrough: true }) res: any) {
    this.logger.log(`POST /auth/verify-totp - verifying login 2FA code`);
    const result = await this.authService.verifyLoginTotp(dto);
    this.setAuthCookies(res, result);
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/setup')
  @HttpCode(HttpStatus.OK)
  async setupTotp(@Request() req: any) {
    return this.authService.setupUserTotp(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/verify-setup')
  @HttpCode(HttpStatus.OK)
  async verifySetupTotp(@Request() req: any, @Body() dto: SetupTotpVerifyDto) {
    return this.authService.verifyAndEnableUserTotp(req.user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  async disableTotp(@Request() req: any, @Body() dto: DisableTotpDto) {
    return this.authService.disableUserTotp(req.user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('2fa/status')
  @HttpCode(HttpStatus.OK)
  async getTotpStatus(@Request() req: any) {
    return this.authService.getUser2faStatus(req.user.id);
  }

  // =========================================================================
  // Admin 2FA Governance Endpoints
  // =========================================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.MEDINEXA_ADMIN, RoleCode.HOSPITAL_ADMIN, 'ADMIN', 'SUPER_ADMIN')
  @Get('admin/users-2fa')
  @HttpCode(HttpStatus.OK)
  async adminGetUsers2fa(@Request() req: any, @Query('search') search?: string, @Query('role') role?: string) {
    return this.authService.adminGetUsers2fa(search, role, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.MEDINEXA_ADMIN, RoleCode.HOSPITAL_ADMIN, 'ADMIN', 'SUPER_ADMIN')
  @Post('admin/users/:id/reset-2fa')
  @HttpCode(HttpStatus.OK)
  async adminResetUserTotp(@Request() req: any, @Param('id') id: string) {
    return this.authService.adminResetUserTotp(id, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.MEDINEXA_ADMIN, RoleCode.HOSPITAL_ADMIN, 'ADMIN', 'SUPER_ADMIN')
  @Patch('admin/users/:id/toggle-2fa')
  @HttpCode(HttpStatus.OK)
  async adminToggleUser2fa(@Request() req: any, @Param('id') id: string, @Body() dto: AdminToggle2faDto) {
    return this.authService.adminToggleUser2fa(id, dto.enabled, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.MEDINEXA_ADMIN, RoleCode.HOSPITAL_ADMIN, 'ADMIN', 'SUPER_ADMIN')
  @Post('admin/users/:id/unlock')
  @HttpCode(HttpStatus.OK)
  async adminUnlockUser(@Request() req: any, @Param('id') id: string) {
    return this.authService.adminUnlockUser(id, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getMe(@Request() req: any) {
    return this.authService.getMe(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  async updateProfile(@Request() req: any, @Body() body: any) {
    return this.authService.updateProfile(req.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/photo')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProfilePhoto(@Request() req: any, @UploadedFile() file: any) {
    return this.authService.uploadProfilePhoto(req.user.id, file);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me/photo')
  async deleteProfilePhoto(@Request() req: any) {
    return this.authService.deleteProfilePhoto(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/settings')
  async getSettings(@Request() req: any) {
    return this.authService.getUserSettings(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/settings')
  async updateSettings(@Request() req: any, @Body() body: any) {
    return this.authService.updateUserSettings(req.user.id, body);
  }

  @Post('register-initiate')
  @HttpCode(HttpStatus.OK)
  async registerInitiate(@Body() dto: RegisterDto) {
    return this.authService.registerInitiate(dto);
  }

  @Post('verify-registration-otp')
  @HttpCode(HttpStatus.CREATED)
  async verifyRegistrationOtp(@Body() body: { email?: string; code: string; registrationToken?: string }) {
    return this.authService.verifyRegistrationOtp(body);
  }

  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Body() body: { email: string; purpose?: any }) {
    return this.authService.resendOtp(body);
  }

  @Post('forgot-password-otp')
  @HttpCode(HttpStatus.OK)
  async forgotPasswordOtp(@Body() body: { email: string }) {
    return this.authService.forgotPasswordOtp(body);
  }

  @Post('reset-password-otp')
  @HttpCode(HttpStatus.OK)
  async resetPasswordOtp(
    @Body()
    body: {
      email: string;
      code: string;
      newPassword: string;
      confirmPassword?: string;
      resetSessionToken?: string;
    },
  ) {
    return this.authService.resetPasswordOtp(body);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('verify-reset-token')
  @HttpCode(HttpStatus.OK)
  async verifyResetToken(@Body('token') token: string) {
    return this.authService.verifyResetToken(token);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Request() req: any, @Res({ passthrough: true }) res: any, @Body('refreshToken') bodyRefreshToken?: string) {
    const cookieToken = req.cookies?.medinexa_refresh_token || req.cookies?.refreshToken;
    const refreshToken = bodyRefreshToken || cookieToken;
    const userIdFallback = req.user?.id;
    this.logger.log(`POST /auth/refresh - rotating and refreshing session token`);
    const result = await this.authService.refreshToken(refreshToken, userIdFallback);
    this.setAuthCookies(res, result);
    return result;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Request() req: any,
    @Res({ passthrough: true }) res: any,
    @Body('refreshToken') bodyRefreshToken?: string,
    @Body('allSessions') allSessions?: boolean,
  ) {
    const cookieToken = req.cookies?.medinexa_refresh_token || req.cookies?.refreshToken;
    const refreshToken = bodyRefreshToken || cookieToken;
    const userId = req.user?.id;
    this.logger.log(`POST /auth/logout - revoking session`);
    const result = await this.authService.logout(refreshToken, userId, allSessions);
    this.clearAuthCookies(res);
    return result;
  }

  // =========================================================================
  // Development / Test Role-Protected Endpoints
  // =========================================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.PATIENT, RoleCode.MEDINEXA_ADMIN)
  @Get('test/patient')
  async testPatientEndpoint(@Request() req: any) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Test authentication endpoints are disabled in production environments.');
    }
    return {
      message: 'Welcome Patient! Access granted to patient test portal.',
      user: req.user,
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.DOCTOR, RoleCode.MEDINEXA_ADMIN)
  @Get('test/doctor')
  async testDoctorEndpoint(@Request() req: any) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Test authentication endpoints are disabled in production environments.');
    }
    return {
      message: 'Welcome Doctor! Access granted to clinical provider test portal.',
      user: req.user,
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleCode.HOSPITAL_ADMIN, RoleCode.MEDINEXA_ADMIN)
  @Get('test/admin')
  async testAdminEndpoint(@Request() req: any) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Test authentication endpoints are disabled in production environments.');
    }
    return {
      message: 'Welcome Administrator! Access granted to facility admin test portal.',
      user: req.user,
    };
  }
}
