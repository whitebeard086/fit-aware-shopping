import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, PrismaService } from '@fit/db';
import { randomUUID } from 'node:crypto';
import { ErrorCodes } from '../common/errors/error-codes';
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
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await this.passwordHasher.hash(password);
    // Rely on the DB unique constraint for email — atomic, no TOCTOU race (WR-02).
    try {
      const user = await this.prisma.user.create({
        data: { email: normalizedEmail, passwordHash },
      });
      // Only tokens ever leave this service — never the User row or the hash (T-02-03).
      return this.signTokens(user.id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: ErrorCodes.EMAIL_TAKEN,
          message: 'Email already registered',
        });
      }
      throw error;
    }
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);

    let valid = false;
    try {
      valid = await this.passwordHasher.verify(user.passwordHash, password);
    } catch {
      // Malformed stored hash is treated as invalid credentials — never a 500.
    }
    if (!valid) throw new UnauthorizedException(INVALID_CREDENTIALS);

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
    if (payload.tokenType !== 'refresh') {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }
    // Simple rotation per D-05: issue a new pair; no server-side storage/revocation in Phase 2.
    return this.signTokens(payload.sub);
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