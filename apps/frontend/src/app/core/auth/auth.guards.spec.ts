import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { authGuard, loginGuard, onboardingGuard, signupGuard } from './auth.guards';
import { AuthService } from './auth.service';

const USER = { id: 'u1', email: 'a@b.co', fullName: 'Ada', emailVerified: false, onboardingCompleted: false, createdAt: '' };

describe('route guards (entry redirects)', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  const run = (guard: typeof authGuard, url = '/') =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)) as Promise<boolean | UrlTree> | boolean | UrlTree;
  const registration = (body: object) => http.expectOne('/api/auth/registration').flush(body);
  const path = (r: boolean | UrlTree) => (r instanceof UrlTree ? router.serializeUrl(r) : r);
  const signIn = () => (auth as unknown as { _user: { set(u: unknown): void } })._user.set(USER);

  it('first visit with no account goes to /signup', async () => {
    const p = run(authGuard, '/dashboard');
    registration({ mode: 'single-user', signupAllowed: true });
    expect(path(await p)).toBe('/signup');
  });

  it('when an account exists, signed-out visitors go to /login without a returnUrl for the home page', async () => {
    const p = run(authGuard, '/dashboard');
    registration({ mode: 'single-user', signupAllowed: false });
    expect(path(await p)).toBe('/login');
  });

  it('deep links keep a returnUrl', async () => {
    const p = run(authGuard, '/automation');
    registration({ mode: 'single-user', signupAllowed: false });
    expect(path(await p)).toBe('/login?returnUrl=%2Fautomation');
  });

  it('open (multi-user) mode always goes to /login', async () => {
    const p = run(authGuard, '/');
    registration({ mode: 'open', signupAllowed: true });
    expect(path(await p)).toBe('/login');
  });

  it('falls back to /login when the API is unreachable', async () => {
    const p = run(authGuard, '/');
    http.expectOne('/api/auth/registration').flush({}, { status: 0, statusText: 'Unknown Error' });
    expect(path(await p)).toBe('/login');
  });

  it('/login forwards to /signup on a fresh install', async () => {
    const a = run(loginGuard);
    registration({ mode: 'single-user', signupAllowed: true });
    expect(path(await a)).toBe('/signup');
  });

  it('/signup forwards to /login once an account exists', async () => {
    const b = run(signupGuard);
    registration({ mode: 'single-user', signupAllowed: false });
    expect(path(await b)).toBe('/login');
  });

  it('/login stays put once an account exists, and registration info is cached', async () => {
    const a = run(loginGuard);
    registration({ mode: 'single-user', signupAllowed: false });
    expect(await a).toBe(true);
    expect(path(await run(signupGuard))).toBe('/login');
    http.expectNone('/api/auth/registration'); // served from cache
  });

  it('signed-in users pass and never hit the registration endpoint', async () => {
    signIn();
    expect(await run(authGuard, '/dashboard')).toBe(true);
    http.expectNone('/api/auth/registration');
  });

  it('onboarding guard sends new users to the wizard until they finish or skip', () => {
    signIn();
    expect(path(run(onboardingGuard) as UrlTree)).toBe('/onboarding');
    auth.deferOnboarding();
    expect(run(onboardingGuard)).toBe(true);
  });

  it('onboarding guard lets users through once onboarding is complete', () => {
    signIn();
    auth.updateLocalUser({ onboardingCompleted: true });
    expect(run(onboardingGuard)).toBe(true);
  });
});
