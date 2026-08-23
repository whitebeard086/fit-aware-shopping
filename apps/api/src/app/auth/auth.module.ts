import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '@fit/db';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthSecurityService } from './auth-security.service';
import { AuthService } from './auth.service';
import { Argon2PasswordHasher, PASSWORD_HASHER } from './password-hasher';

@Module({
  imports: [
    PrismaModule,
    // registerAsync (not register): the factory runs at module-init time, AFTER
    // ConfigModule.forRoot() has loaded .env into ConfigService. A plain
    // register({ secret: process.env.JWT_SECRET }) captures the env at module
    // evaluation time, which in the webpack bundle precedes forRoot()'s body -
    // leaving the secret undefined at runtime (smoke-proven 500).
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    // Owns its dedicated ioredis client (no RedisModule needed — mirrors how
    // RedisMappingService is provided directly in ExtractionCoreModule).
    AuthSecurityService,
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    AuthGuard,
  ],
  exports: [AuthService],
})
export class AuthModule {}