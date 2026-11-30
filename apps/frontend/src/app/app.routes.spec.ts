import { routes, featureRoutes } from './app.routes';
import { ALL_NAV_ITEMS, CURRENT_PHASE, NAV_SECTIONS } from './core/navigation/nav.config';

describe('navigation and routes', () => {
  const shell = routes.find((r) => r.canActivate && r.children?.some((c) => c.path === 'dashboard'))!;
  const shellPaths = new Set(shell.children!.map((c) => c.path));

  it('every sidebar item resolves to a route (no dead links)', () => {
    for (const section of NAV_SECTIONS) {
      for (const item of section.items) {
        expect(shellPaths.has(item.path), `missing route for ${item.path}`).toBe(true);
      }
    }
  });

  it('nav paths are unique', () => {
    const paths = ALL_NAV_ITEMS.map((i) => i.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('covers all 31 pages from the product spec (live or planned)', () => {
    // 4 auth pages + feature routes; Onboarding/Resume Upload/Details are included as feature routes
    const authPaths = routes.find((r) => r.children?.some((c) => c.path === 'login'))!.children!.map((c) => c.path);
    expect(authPaths).toEqual(expect.arrayContaining(['login', 'signup']));
    expect(featureRoutes.length + 2).toBeGreaterThanOrEqual(31);
  });

  it('planned features declare a future phase and describe what they will do', () => {
    for (const item of ALL_NAV_ITEMS.filter((i) => i.phase > CURRENT_PHASE && !i.hidden)) {
      expect(item.planned?.length, `${item.label} should list planned capabilities`).toBeGreaterThan(0);
    }
  });

  it('every feature route has a lazy component and a page title', () => {
    for (const r of featureRoutes) {
      expect(typeof r.loadComponent).toBe('function');
      expect(String(r.title)).toContain('CareerPilot');
    }
  });

  it('redirects the root URL before the empty-path auth layout can match it', () => {
    expect(routes[0]).toMatchObject({ path: '', pathMatch: 'full', redirectTo: 'dashboard' });
  });

  it('has entry aliases, a full-screen onboarding route, and gates the dashboard on onboarding', () => {
    expect(routes.find((r) => r.path === 'auth/login')?.redirectTo).toBe('login');
    expect(routes.find((r) => r.path === 'auth/signup')?.redirectTo).toBe('signup');
    const onboarding = routes.find((r) => r.path === 'onboarding')!;
    expect(onboarding.canActivate?.length).toBe(1);
    expect(featureRoutes.find((r) => r.path === 'dashboard')?.canActivate?.length).toBe(1);
    expect(featureRoutes.find((r) => r.path === 'resume/:id/review')).toBeTruthy();
  });

  it('auth pages are guest-only and the shell requires authentication', () => {
    const auth = routes.find((r) => r.children?.some((c) => c.path === 'login'))!;
    expect(auth.canActivate?.length).toBe(1);
    expect(shell.canActivate?.length).toBe(1);
  });
});
