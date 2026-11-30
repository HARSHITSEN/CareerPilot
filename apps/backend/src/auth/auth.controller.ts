import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AuthResponse, RegistrationInfo, SessionInfo } from '@careerpilot/shared-types';
import { Public } from '../common/decorators/public.decorator';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { REFRESH_COOKIE } from '../common/security/cookie-names';
import { AuthCookiesService } from './auth-cookies.service';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, PasswordResetConfirmDto, PasswordResetRequestDto, SignupDto } from './dto/auth.dto';
import type { ClientInfo } from './token.service';

const STRICT = { default: { limit: 10, ttl: 60_000 } };

function clientOf(req: Request): ClientInfo {
  return { userAgent: req.header('user-agent') ?? null, ipAddress: req.ip ?? null };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookiesService,
  ) {}

  /** Issues the CSRF cookie for the SPA before its first state-changing request. */
  @Public()
  @Get('csrf')
  csrf(@Res({ passthrough: true }) res: Response): { ok: true } {
    this.cookies.setCsrfCookie(res);
    return { ok: true };
  }

  @Public()
  @Get('registration')
  registration(): Promise<RegistrationInfo> {
    return this.auth.registrationInfo();
  }

  @Public()
  @Throttle(STRICT)
  @Post('signup')
  async signup(@Body() dto: SignupDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    const { user, tokens } = await this.auth.signup(dto, clientOf(req));
    this.cookies.setAuthCookies(res, tokens);
    return { user };
  }

  @Public()
  @Throttle(STRICT)
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    const { user, tokens } = await this.auth.login(dto, clientOf(req));
    this.cookies.setAuthCookies(res, tokens);
    return { user };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(204)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const raw = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
    try {
      const tokens = await this.auth.refresh(raw, clientOf(req));
      this.cookies.setAuthCookies(res, tokens);
    } catch (e) {
      this.cookies.clearAuthCookies(res);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthContext, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(user.userId, user.sessionId, clientOf(req));
    this.cookies.clearAuthCookies(res);
  }

  @Get('me')
  async me(@CurrentUser() user: AuthContext): Promise<AuthResponse> {
    return { user: await this.auth.me(user.userId) };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password-reset/request')
  @HttpCode(202)
  async requestReset(@Body() dto: PasswordResetRequestDto, @Req() req: Request): Promise<{ message: string }> {
    await this.auth.requestPasswordReset(dto.email, clientOf(req));
    return { message: 'If an account exists for that email, a reset link has been generated.' };
  }

  @Public()
  @Throttle(STRICT)
  @Post('password-reset/confirm')
  @HttpCode(204)
  async confirmReset(@Body() dto: PasswordResetConfirmDto, @Req() req: Request): Promise<void> {
    await this.auth.confirmPasswordReset(dto, clientOf(req));
  }

  @Throttle(STRICT)
  @Post('change-password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthContext, @Body() dto: ChangePasswordDto, @Req() req: Request): Promise<void> {
    await this.auth.changePassword(user.userId, user.sessionId, dto, clientOf(req));
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthContext): Promise<SessionInfo[]> {
    return this.auth.listSessions(user.userId, user.sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(@CurrentUser() user: AuthContext, @Param('id') id: string, @Req() req: Request): Promise<void> {
    await this.auth.revokeSessionForUser(user.userId, id, clientOf(req));
  }
}
