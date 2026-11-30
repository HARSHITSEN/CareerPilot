import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Default landing pages never need to be remembered as a returnUrl. */
const DEFAULT_URLS = new Set(['', '/', '/dashboard']);

/**
 * Protected pages. Unauthenticated visitors go to:
 *  - /signup when the installation has no account yet (first run)
 *  - /login otherwise (with returnUrl for deep links)
 * The session itself is restored by the app initializer before the first navigation.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) return true;
  if (await auth.needsFirstAccount()) return router.createUrlTree(['/signup']);
  return router.createUrlTree(['/login'], { queryParams: DEFAULT_URLS.has(state.url) ? {} : { returnUrl: state.url } });
};

/** Login/signup/reset pages: signed-in users go straight to the app. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).createUrlTree(['/dashboard']) : true;
};

/** /login on a fresh installation (no account yet) forwards to /signup. */
export const loginGuard: CanActivateFn = async () => {
  // inject() must run before any await (injection context ends at the first await).
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await auth.needsFirstAccount()) ? router.createUrlTree(['/signup']) : true;
};

/** /signup when sign-up is closed (single-user account exists) forwards to /login. */
export const signupGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const r = await auth.registrationInfo();
  return r && !r.signupAllowed ? router.createUrlTree(['/login']) : true;
};

/** Signed-in users who haven't finished (or skipped) onboarding land in the wizard first. */
export const onboardingGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const user = auth.user();
  if (!user || user.onboardingCompleted || auth.onboardingDeferred()) return true;
  return inject(Router).createUrlTree(['/onboarding']);
};
