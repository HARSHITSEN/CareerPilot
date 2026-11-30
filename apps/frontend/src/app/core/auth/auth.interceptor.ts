import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const NO_REFRESH = ['/api/auth/login', '/api/auth/signup', '/api/auth/refresh', '/api/auth/csrf', '/api/auth/password-reset'];

/**
 * On 401 from a protected endpoint: refresh the session once (rotating cookies)
 * and replay the request. If refresh fails, clear the session and go to login.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || NO_REFRESH.some((p) => req.url.startsWith(p))) {
        return throwError(() => err);
      }
      return auth.refreshSession().pipe(
        // Refresh issues a new CSRF cookie, so the replay must carry the fresh value.
        switchMap(() => next(withFreshCsrf(req))),
        catchError((refreshErr: unknown) => {
          if (auth.isAuthenticated()) {
            auth.clearSession();
            void router.navigate(['/login'], { queryParams: { returnUrl: router.url, reason: 'expired' } });
          }
          return throwError(() => refreshErr);
        }),
      );
    }),
  );
};

function withFreshCsrf(req: HttpRequest<unknown>): HttpRequest<unknown> {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return req;
  const token = readCookie('cp_csrf');
  return token ? req.clone({ setHeaders: { 'X-CSRF-Token': token } }) : req;
}

export function readCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}
