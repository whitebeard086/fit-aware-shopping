import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, PrismaService } from '@fit/db';
import { randomUUID } from 'node:crypto';
import { ErrorCodes } from '../common/errors/error-codes';
import {
  AUTH_LOCKOUT_THRESHOLD,
  AUTH_LOCKOUT_WINDOW_SEC,
  AuthSecurityService,
} from './auth-security.service';
import { PASSWORD_HASHER } from './password-hasher';
import type { PasswordHasher } from './password-hasher';

// Identical payload for unknown-email vs wrong-password: no user enumeration (T-02-11).
const INVALID_CREDENTIALS = {
  code: ErrorCodes.INVALID_CREDENTIALS,
  message: 'Invalid credentials',
};

const INVALID_REFRESH_TOKEN = {
  code: ErrorCodes.INVALID_CREDENTIALS,
  message: 'Invalid refresh token',
};

interface RefreshPayload {
  sub: string;
  tokenType?: string;
  jti?: string;
  exp?: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    private readonly security: AuthSecurityService,
  ) {}

  async register(email: string, password: string, ip?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    await this.assertNotLocked(normalizedEmail, ip);
    const passwordHash = await this.passwordHasher.hash(password);
    // Rely on the DB unique constraint for email — atomic, no TOCTOU race (WR-02).
    try {
      const user = await this.prisma.user.create({
        data: { email: normalizedEmail, passwordHash },
      });
      await this.clearAuthFailures(normalizedEmail, ip);
      // Only tokens ever leave this service — never the User row or the hash (T-02-03).
      return this.signTokens(user.id);
    } catch (error) {
      // Any failed attempt (including EMAIL_TAKEN) feeds the brute-force counters.
      await this.recordAuthFailure(normalizedEmail, ip);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: ErrorCodes.EMAIL_TAKEN,
          message: 'Email already registered',
        });
      }
      throw error;
    }
  }

  async login(email: string, password: string, ip?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    await this.assertNotLocked(normalizedEmail, ip);
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!user) {
      await this.recordAuthFailure(normalizedEmail, ip);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    let valid = false;
    try {
      valid = await this.passwordHasher.verify(user.passwordHash, password);
    } catch {
      // Malformed stored hash is treated as invalid credentials — never a 500.
    }
    if (!valid) {
      await this.recordAuthFailure(normalizedEmail, ip);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.clearAuthFailures(normalizedEmail, ip);
    return this.signTokens(user.id);
  }

  async refresh(refreshToken: string) {
    let payload: RefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshPayload>(refreshToken, {
        secret: this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
    // Reject access tokens (no tokenType claim) replayed as refresh tokens (T-02-04).
    if (payload.tokenType !== 'refresh' || !payload.jti || typeof payload.exp !== 'number') {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
    // Rotation + replay revocation per D-01: check the denylist BEFORE re-issuing
    // (order IS the replay protection), then denylist the consumed jti for its
    // EXACT remaining lifetime — never a fixed ≈7d approximation.
    if (await this.security.isRevoked(payload.jti)) {
      throw new UnauthorizedException({
        code: ErrorCodes.TOKEN_REVOKED,
        message: 'Refresh token has been revoked',
      });
    }
    const remainingTtlSeconds = Math.max(1, payload.exp - Math.floor(Date.now() / 1000));
    await this.security.revoke(payload.jti, remainingTtlSeconds);
    return this.signTokens(payload.sub);
  }

  /**
   * ENTRY PRE-CHECK: locked callers short-circuit BEFORE argon2id verification,
   * so lockouts cost O(1) Redis reads instead of an expensive hash per attempt.
   * The response is identical for unknown-email and wrong-password paths (no
   * enumeration) and matches the throttler's structured 429 shape.
   */
  private async assertNotLocked(acctKey: string, ip?: string): Promise<void> {
    const acctLocked = await this.security.isLocked('acct', acctKey);
    const ipLocked = ip ? await this.security.isLocked('ip', ip) : false;
    if (acctLocked || ipLocked) {
      throw new HttpException(
        { code: ErrorCodes.RATE_LIMITED, message: 'Too many attempts, try later' },
        429,
      );
    }
  }

  /** Record a failure on BOTH the account-email key and the caller-IP key. */
  private recordAuthFailure(acctKey: string, ip?: string): Promise<void> {
    return Promise.all([
      this.security.recordFailure('acct', acctKey, AUTH_LOCKOUT_WINDOW_SEC, AUTH_LOCKOUT_THRESHOLD),
      ip ? this.security.recordFailure('ip', ip, AUTH_LOCKOUT_WINDOW_SEC, AUTH_LOCKOUT_THRESHOLD) : Promise.resolve(),
    ]).then(() => undefined);
  }

  /** Clear failures on BOTH keys (also releases any active lock early). */
  private clearAuthFailures(acctKey: string, ip?: string): Promise<void> {
    return Promise.all([
      this.security.clearFailures('acct', acctKey),
      ip ? this.security.clearFailures('ip', ip) : Promise.resolve(),
    ]).then(() => undefined);
  }

  private async signTokens(userId: string) {
    // jti makes each token unique so a "new pair" is byte-different even within the same iat second.
    const accessToken = await this.jwtService.signAsync({
      sub: userId,
      jti: randomUUID(),
    });
    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, tokenType: 'refresh', jti: randomUUID() },
      // SEPARATE secret from the access token (research Pattern 2, T-02-04).
      { secret: this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET'), expiresIn: '7d' },
    );
    return { accessToken, refreshToken };
  }
}