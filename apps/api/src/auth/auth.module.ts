import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RolesGuard } from './guards/roles.guard';

import { OtpService } from './otp.service';
import { TotpService } from './totp.service';
import { TotpCryptoService } from './totp-crypto.service';
import { RefreshTokenService } from './refresh-token.service';

import { StorageModule } from '../storage/storage.module';

import { getJwtSecret } from '../common/utils/jwt-secret.util';

@Module({
  imports: [
    StorageModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = getJwtSecret(configService.get<string>('JWT_SECRET'));
        const expiry = configService.get<string>('JWT_EXPIRES_IN') || '15m';
        return {
          secret,
          signOptions: {
            expiresIn: expiry as any,
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OtpService, TotpService, TotpCryptoService, RefreshTokenService, JwtStrategy, RolesGuard],
  exports: [AuthService, OtpService, TotpService, TotpCryptoService, RefreshTokenService, JwtStrategy, PassportModule],
})
export class AuthModule {}
