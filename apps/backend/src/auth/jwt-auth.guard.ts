import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import type { AuthenticatedRequest } from '../common/decorators/current-user.decorator';
import { ACCESS_COOKIE } from '../common/security/cookie-names';
import { TokenService } from './token.service';

/** Global guard: every route requires a valid access cookie unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedException('Authentication required');

    let payload;
    try {
      payload = await this.tokens.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException('Access token invalid or expired');
    }
    if (!(await this.tokens.isSessionActive(payload.sid))) {
      throw new UnauthorizedException('Session has ended');
    }
    req.auth = { userId: payload.sub, sessionId: payload.sid, email: payload.email };
    return true;
  }
}
