import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Observable, shareReplay, finalize } from 'rxjs';
import type { AuthResponse, AuthUser, RegistrationInfo } from '@careerpilot/shared-types';

export interface SignupPayload {
  email: string;
  password: string;
  fullName: string;
}

/**
 * Session state. Tokens live in httpOnly cookies, so the SPA only ever knows
 * the user object - it never reads or stores a token.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _user = signal<AuthUser | null>(null);
  private readonly _initialised = signal(false);
  private refresh$: Observable<void> | null = null;

  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly initialised = this._initialised.asReadonly();
  readonly initials = computed(() =>
    (this._user()?.fullName ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  /** Called once at app start: ensure CSRF cookie, then restore the session if one exists. */
  async init(): Promise<void> {
    try {
      await firstValueFrom(this.http.get('/api/auth/csrf'));
      const res = await firstValueFrom(this.http.get<AuthResponse>('/api/auth/me'));
      this._user.set(res.user);
    } catch {
      this._user.set(null);
    } finally {
      this._initialised.set(true);
    }
  }

  registration(): Observable<RegistrationInfo> {
    return this.http.get<RegistrationInfo>('/api/auth/registration');
  }

  private registration$: Promise<RegistrationInfo | null> | null = null;

  /** Cached registration state used by route guards. null when the API is unreachable. */
  registrationInfo(): Promise<RegistrationInfo | null> {
    this.registration$ ??= firstValueFrom(this.registration()).catch(() => {
      this.registration$ = null; // retry next time
      return null;
    });
    return this.registration$;
  }

  /** True when this installation has no account yet (single-user mode) - first visit goes to signup. */
  async needsFirstAccount(): Promise<boolean> {
    const r = await this.registrationInfo();
    return !!r && r.mode === 'single-user' && r.signupAllowed;
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const res = await firstValueFrom(this.http.post<AuthResponse>('/api/auth/login', { email, password }));
    this._user.set(res.user);
    return res.user;
  }

  async signup(payload: SignupPayload): Promise<AuthUser> {
    const res = await firstValueFrom(this.http.post<AuthResponse>('/api/auth/signup', payload));
    this.registration$ = null; // an account now exists
    this._user.set(res.user);
    return res.user;
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', {}));
    } catch {
      /* session may already be gone - clear locally regardless */
    }
    this.clearSession();
    await this.router.navigateByUrl('/login');
  }

  requestPasswordReset(email: string): Promise<{ message: string }> {
    return firstValueFrom(this.http.post<{ message: string }>('/api/auth/password-reset/request', { email }));
  }

  confirmPasswordReset(token: string, newPassword: string): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/auth/password-reset/confirm', { token, newPassword }));
  }

  /** Single-flight refresh: concurrent 401s share one refresh request. */
  refreshSession(): Observable<void> {
    this.refresh$ ??= this.http.post<void>('/api/auth/refresh', {}).pipe(
      finalize(() => (this.refresh$ = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refresh$;
  }

  /** "Skip for now" on the onboarding wizard - remembered for this browser session only. */
  readonly onboardingDeferred = signal(readDeferred());

  deferOnboarding(): void {
    this.onboardingDeferred.set(true);
    try {
      sessionStorage.setItem('cp-onboarding-deferred', '1');
    } catch {
      /* ignore */
    }
  }

  updateLocalUser(patch: Partial<AuthUser>): void {
    const u = this._user();
    if (u) this._user.set({ ...u, ...patch });
  }

  clearSession(): void {
    this._user.set(null);
  }
}

function readDeferred(): boolean {
  try {
    return sessionStorage.getItem('cp-onboarding-deferred') === '1';
  } catch {
    return false;
  }
}

export function isHttpError(e: unknown, status?: number): e is HttpErrorResponse {
  return e instanceof HttpErrorResponse && (status === undefined || e.status === status);
}
