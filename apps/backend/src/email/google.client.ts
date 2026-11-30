import { createHash } from 'node:crypto';
import type { GmailMessage } from './mime';

/** Least-privilege scopes: read mail (to detect replies) and send mail you approve. No delete/modify. */
export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
/** Calendar: create/update/delete events only (no access to other calendar data or settings). */
export const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.events'];

const TIMEOUT_MS = 15_000;

/** Official Google endpoints. Overrides exist only so tests can use a local fake server. */
function base(name: 'GOOGLE_AUTH_BASE' | 'GOOGLE_TOKEN_BASE' | 'GMAIL_API_BASE' | 'GOOGLE_CALENDAR_BASE', fallback: string): string {
  const override = process.env['NODE_ENV'] === 'test' ? process.env[name] : undefined;
  return override ?? fallback;
}
const authBase = () => base('GOOGLE_AUTH_BASE', 'https://accounts.google.com');
const tokenBase = () => base('GOOGLE_TOKEN_BASE', 'https://oauth2.googleapis.com');
const gmailBase = () => base('GMAIL_API_BASE', 'https://gmail.googleapis.com');
const calendarBase = () => base('GOOGLE_CALENDAR_BASE', 'https://www.googleapis.com');

export class GoogleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** true when the user must reconnect (revoked/expired refresh token, missing scope) */
    readonly authRequired = false,
  ) {
    super(message);
  }
}

export interface GoogleClientCredentials {
  clientId: string;
  clientSecret: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scopes: string[];
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function buildAuthUrl(c: GoogleClientCredentials, redirectUri: string, state: string, verifier: string, scopes: string[] = GMAIL_SCOPES): string {
  const p = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: 'S256',
  });
  return `${authBase()}/o/oauth2/v2/auth?${p.toString()}`;
}

export async function call<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  } catch (e) {
    throw new GoogleApiError(e instanceof Error && e.name === 'TimeoutError' ? 'Google did not respond in time' : 'Could not reach Google', 0);
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const err = body['error'];
    const code = typeof err === 'string' ? err : ((err as { status?: string; message?: string } | undefined)?.status ?? '');
    const desc = typeof body['error_description'] === 'string' ? body['error_description'] : ((err as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`);
    const authRequired = code === 'invalid_grant' || res.status === 401 || code === 'PERMISSION_DENIED' || code === 'UNAUTHENTICATED';
    if (res.status === 429) throw new GoogleApiError('Gmail rate limit reached - try again later', 429);
    throw new GoogleApiError(`Google error: ${String(desc).slice(0, 200)}`, res.status, authRequired);
  }
  return body as T;
}

const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

function toTokenSet(r: TokenResponse, previousRefresh: string | null = null): TokenSet {
  return { accessToken: r.access_token, refreshToken: r.refresh_token ?? previousRefresh, expiresAt: Date.now() + (r.expires_in - 60) * 1000, scopes: (r.scope ?? '').split(' ').filter(Boolean) };
}

export async function exchangeCode(c: GoogleClientCredentials, code: string, verifier: string, redirectUri: string): Promise<TokenSet> {
  const r = await call<TokenResponse>(`${tokenBase()}/token`, form({ code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }));
  return toTokenSet(r);
}

export async function refreshAccessToken(c: GoogleClientCredentials, refreshToken: string): Promise<TokenSet> {
  const r = await call<TokenResponse>(`${tokenBase()}/token`, form({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }));
  return toTokenSet(r, refreshToken);
}

export async function revokeToken(token: string): Promise<void> {
  await call(`${tokenBase()}/revoke`, form({ token })).catch(() => undefined); // best effort
}

const auth = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` });

export function gmailProfile(accessToken: string): Promise<{ emailAddress: string }> {
  return call(`${gmailBase()}/gmail/v1/users/me/profile`, { headers: auth(accessToken) });
}

export async function listMessageIds(accessToken: string, q: string, max: number): Promise<string[]> {
  const p = new URLSearchParams({ q, maxResults: String(max) });
  const r = await call<{ messages?: { id: string }[] }>(`${gmailBase()}/gmail/v1/users/me/messages?${p.toString()}`, { headers: auth(accessToken) });
  return (r.messages ?? []).map((m) => m.id);
}

export function getMessage(accessToken: string, id: string): Promise<GmailMessage> {
  return call(`${gmailBase()}/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`, { headers: auth(accessToken) });
}

export function sendMessage(accessToken: string, raw: string, threadId?: string | null): Promise<{ id: string; threadId: string }> {
  return call(`${gmailBase()}/gmail/v1/users/me/messages/send`, { method: 'POST', headers: { ...auth(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify({ raw, ...(threadId ? { threadId } : {}) }) });
}

// ---------------- Google Calendar ----------------

export interface CalendarEventBody {
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  reminders: { useDefault: false; overrides: { method: 'popup' | 'email'; minutes: number }[] };
  extendedProperties?: { private: Record<string, string> };
}

const events = () => `${calendarBase()}/calendar/v3/calendars/primary/events`;

export function insertEvent(accessToken: string, body: CalendarEventBody): Promise<{ id: string; htmlLink?: string }> {
  return call(events(), { method: 'POST', headers: { ...auth(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function patchEvent(accessToken: string, id: string, body: CalendarEventBody): Promise<{ id: string; htmlLink?: string }> {
  return call(`${events()}/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { ...auth(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export async function deleteEvent(accessToken: string, id: string): Promise<void> {
  try {
    await call(`${events()}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth(accessToken) });
  } catch (e) {
    if (e instanceof GoogleApiError && (e.status === 404 || e.status === 410)) return; // already gone
    throw e;
  }
}

/** Events in a window that CareerPilot created (used for duplicate detection). */
export async function findEvents(accessToken: string, privateProperty: string, timeMin: string, timeMax: string): Promise<{ id: string }[]> {
  const p = new URLSearchParams({ privateExtendedProperty: privateProperty, timeMin, timeMax, singleEvents: 'true', maxResults: '10' });
  const r = await call<{ items?: { id: string }[] }>(`${events()}?${p.toString()}`, { headers: auth(accessToken) });
  return r.items ?? [];
}
