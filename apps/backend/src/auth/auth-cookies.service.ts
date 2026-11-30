import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { AppConfigService } from '../config/app-config.service';
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '../common/security/cookie-names';
import { randomToken } from '../common/security/crypto.util';
import type { IssuedTokens } from './token.service';

/**
 * Tokens never touch JavaScript: access + refresh cookies are httpOnly.
 * The refresh cookie is scoped to /api/auth so it is only sent to auth endpoints.
 */
@Injectable()
export class AuthCookiesService {
  constructor(private readonly config: AppConfigService) {}

  private base(): CookieOptions {
    return { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'lax' };
  }

  setAuthCookies(res: Response, tokens: IssuedTokens): void {
    res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...this.base(), path: '/api', maxAge: this.config.accessTokenTtlSeconds * 1000 });
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...this.base(), path: '/api/auth', expires: tokens.refreshExpiresAt });
    this.setCsrfCookie(res);
  }

  /** Readable by the SPA (not httpOnly) so it can echo it in the X-CSRF-Token header. */
  setCsrfCookie(res: Response): string {
    const token = randomToken(24);
    res.cookie(CSRF_COOKIE, token, { httpOnly: false, secure: this.config.cookieSecure, sameSite: 'strict', path: '/' });
    return token;
  }

  clearAuthCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, { ...this.base(), path: '/api' });
    res.clearCookie(REFRESH_COOKIE, { ...this.base(), path: '/api/auth' });
  }
}
