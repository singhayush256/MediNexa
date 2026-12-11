import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../interfaces/jwt-payload.interface';
import { UserStatus } from '@medinexa/types';
import { getJwtSecret } from '../../common/utils/jwt-secret.util';

function extractJwtFromHeaderOrCookie(req: any): string | null {
  const fromHeader = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (fromHeader) return fromHeader;
  return req?.cookies?.medinexa_access_token || null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = getJwtSecret(configService.get<string>('JWT_SECRET'));

    super({
      jwtFromRequest: extractJwtFromHeaderOrCookie,
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        role: true,
        organization: true,
        facility: true,
        patientProfile: true,
        doctorProfile: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status !== UserStatus.ACTIVE || user.isActive === false) {
      throw new UnauthorizedException('Account is suspended or disabled');
    }

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      status: user.status,
      roleCode: user.role.code,
      role: user.role.code,
      organizationId: user.organizationId,
      facilityId: user.facilityId,
      organization: user.organization,
      facility: user.facility,
      patientProfile: user.patientProfile,
      doctorProfile: user.doctorProfile,
    };
  }
}
