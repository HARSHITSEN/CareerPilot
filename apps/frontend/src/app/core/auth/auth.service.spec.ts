import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

const USER = { id: 'u1', email: 'a@b.co', fullName: 'Ada Lovelace', emailVerified: false, onboardingCompleted: false, createdAt: '2026-01-01T00:00:00Z' };

describe('AuthService + authInterceptor', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });
  afterEach(() => http.verify());

  async function flushInit(meStatus: number) {
    const p = auth.init();
    http.expectOne('/api/auth/csrf').flush({ ok: true });
    await Promise.resolve();
    const me = http.expectOne('/api/auth/me');
    if (meStatus === 200) me.flush({ user: USER });
    else me.flush({}, { status: meStatus, statusText: 'err' });
    return p;
  }

  it('restores an existing session on init', async () => {
    await flushInit(200);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.initials()).toBe('AL');
    expect(auth.initialised()).toBe(true);
  });

  it('refreshes once on 401 and replays the request', async () => {
    await flushInit(200);
    const result = firstValueFrom(client.get<{ ok: boolean }>('/api/analytics/dashboard'));
    http.expectOne('/api/analytics/dashboard').flush({}, { status: 401, statusText: 'Unauthorized' });
    http.expectOne('/api/auth/refresh').flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne('/api/analytics/dashboard').flush({ ok: true });
    expect(await result).toEqual({ ok: true });
  });

  it('concurrent 401s share a single refresh', async () => {
    await flushInit(200);
    const a = firstValueFrom(client.get('/api/a'));
    const b = firstValueFrom(client.get('/api/b'));
    http.expectOne('/api/a').flush({}, { status: 401, statusText: '' });
    http.expectOne('/api/b').flush({}, { status: 401, statusText: '' });
    const refreshes = http.match('/api/auth/refresh');
    expect(refreshes.length).toBe(1);
    refreshes[0]!.flush(null, { status: 204, statusText: '' });
    http.expectOne('/api/a').flush(1);
    http.expectOne('/api/b').flush(2);
    expect(await Promise.all([a, b])).toEqual([1, 2]);
  });

  it('clears the session and redirects to login when refresh fails', async () => {
    await flushInit(200);
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const result = firstValueFrom(client.get('/api/x')).catch((e: unknown) => e);
    http.expectOne('/api/x').flush({}, { status: 401, statusText: '' });
    http.expectOne('/api/auth/refresh').flush({}, { status: 401, statusText: '' });
    await result;
    expect(auth.isAuthenticated()).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/login'], expect.objectContaining({ queryParams: expect.objectContaining({ reason: 'expired' }) }));
  });

  it('does not try to refresh for login failures', async () => {
    const result = auth.login('a@b.co', 'bad').catch((e: unknown) => e);
    http.expectOne('/api/auth/login').flush({ message: 'Invalid email or password' }, { status: 401, statusText: '' });
    http.expectNone('/api/auth/refresh');
    await result;
    expect(auth.isAuthenticated()).toBe(false);
  });
});
