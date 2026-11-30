import { HttpErrorResponse } from '@angular/common/http';
import type { ApiError } from '@careerpilot/shared-types';

/** Turns any HTTP failure into a human-readable list of messages. */
export function errorMessages(err: unknown, fallback = 'Something went wrong. Please try again.'): string[] {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return ['Cannot reach the CareerPilot server. Is the backend running?'];
    if (err.status === 429) return ['Too many attempts. Please wait a minute and try again.'];
    const body = err.error as Partial<ApiError> | null;
    if (body?.message) return Array.isArray(body.message) ? body.message : [body.message];
    if (err.status >= 500) return ['The server hit an unexpected error. Check the backend logs.'];
  }
  return [fallback];
}

export function errorMessage(err: unknown, fallback?: string): string {
  return errorMessages(err, fallback).join(' ');
}
