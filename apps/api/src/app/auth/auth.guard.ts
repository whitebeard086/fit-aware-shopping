import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);

interface AuthenticatedRequest extends Request {
  user?: { sub: string };
}

/**
 * Fail-closed global guard (research Pattern 2, docs pattern — no Passport).
 * Routes are guarded unless explicitly marked @Public(); a missing, malformed
 * or invalid Bearer token always yields 401. Verified payload lands on
 * request.user for downstream ownership checks (D-06).
 *
 * @OptionalAuth() (plan 02-04 checker finding) is the evaluate-route branch —
 * deliberately NOT @Public(): anonymous calls pass with request.user unset, but
 * a PRESENT Bearer token is still verified (invalid/expired -> 401). The
 * fitProfileId path is then enforced in fit.service (401 AUTH_REQUIRED when a
 * fitProfileId arrives without a userSub) — an IDOR-safe split.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const isOptionalAuth = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isOptionalAuth) {
      const header = request.headers.authorization;
      // Anonymous call: no Authorization header -> request.user stays undefined
      if (!header) return true;
      const [type, token] = header.split(' ');
      if (type !== 'Bearer' || !token) throw new UnauthorizedException();
      try {
        request.user = await this.jwtService.verifyAsync(token);
      } catch {
        throw new UnauthorizedException();
      }
      return true;
    }

    // Strict branch (02-02 behavior, byte-identical): no metadata -> 401 on
    // missing/invalid token.
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    try {
      request.user = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }
}