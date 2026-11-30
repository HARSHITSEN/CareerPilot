import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route as not requiring authentication. Everything else is protected by default. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SKIP_CSRF_KEY = 'skipCsrf';
/** Only for endpoints that cannot carry the CSRF header (none in Phase 1). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);
