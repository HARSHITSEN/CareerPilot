import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import type { GmailConnectionInfo } from '@careerpilot/shared-types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '../common/security/crypto.util';
import { AppConfigService } from '../config/app-config.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildAuthUrl, CALENDAR_SCOPES, exchangeCode, GMAIL_SCOPES, GoogleApiError, gmailProfile, refreshAccessToken, revokeToken } from './google.client';

const PLATFORM = 'gmail';
export const CALENDAR_PLATFORM = 'google_calendar';
const STATE_TTL_MS = 10 * 60_000;
export const DAILY_SEND_LIMIT = 20;

interface StoredCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken?: string | null;
  accessToken?: string | null;
  expiresAt?: number | null;
  email?: string | null;
}

/**
 * Gmail connection with the user's OWN Google Cloud OAuth client (free, no CareerPilot servers involved).
 * Authorization code flow + PKCE + single-use state; tokens are AES-256-GCM encrypted at rest and never
 * returned by the API.
 */
@Injectable()
export class GmailConnectionService {
  private readonly logger = new Logger(GmailConnectionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}

  get redirectUri(): string {
    return `${this.config.appOrigin.replace(/\/$/, '')}/api/email/oauth/callback`;
  }

  private async row(userId: string) {
    return this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: PLATFORM } } });
  }

  private read(enc: string | null | undefined): StoredCredentials | null {
    if (!enc) return null;
    try {
      return JSON.parse(decryptSecret(enc, this.config.credentialsEncryptionKey)) as StoredCredentials;
    } catch {
      this.logger.warn('Stored Gmail credentials could not be decrypted (encryption key changed?)');
      return null;
    }
  }

  private write(c: StoredCredentials): string {
    return encryptSecret(JSON.stringify(c), this.config.credentialsEncryptionKey);
  }

  async info(userId: string): Promise<GmailConnectionInfo> {
    const row = await this.row(userId);
    const creds = this.read(row?.encryptedCredentials);
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const sentToday = await this.prisma.emailMessage.count({ where: { userId, direction: 'OUTBOUND', status: 'SENT', providerMessageId: { not: null }, sentAt: { gte: dayStart } } });
    const connected = row?.status === 'CONNECTED' && !!creds?.refreshToken;
    return {
      clientConfigured: !!creds?.clientId,
      clientIdHint: creds?.clientId ? `${creds.clientId.slice(0, 8)}…${creds.clientId.slice(-28)}` : null,
      connected,
      status: row?.status ?? 'NOT_CONNECTED',
      email: connected ? (creds?.email ?? null) : null,
      scopes: connected ? (row?.scopes ?? []) : [],
      connectedAt: row?.connectedAt?.toISOString() ?? null,
      lastSyncAt: row?.lastSyncAt?.toISOString() ?? null,
      lastError: row?.lastError ?? null,
      redirectUri: this.redirectUri,
      sentToday,
      dailySendLimit: DAILY_SEND_LIMIT,
    };
  }

  async saveClient(userId: string, clientId: string, clientSecret: string): Promise<GmailConnectionInfo> {
    clientId = clientId.trim();
    clientSecret = clientSecret.trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new BadRequestException('The client ID should end with ".apps.googleusercontent.com". Copy it from Google Cloud → APIs & Services → Credentials.');
    if (clientSecret.length < 10 || /\s/.test(clientSecret)) throw new BadRequestException('That client secret does not look right. Copy it from the same OAuth client.');
    const existing = this.read((await this.row(userId))?.encryptedCredentials);
    // A different client invalidates tokens issued to the old one.
    const keepTokens = existing && existing.clientId === clientId;
    const creds: StoredCredentials = keepTokens ? { ...existing, clientSecret } : { clientId, clientSecret };
    await this.prisma.platformConnection.upsert({
      where: { userId_platform: { userId, platform: PLATFORM } },
      create: { userId, platform: PLATFORM, status: 'NOT_CONNECTED', encryptedCredentials: this.write(creds) },
      update: { encryptedCredentials: this.write(creds), ...(keepTokens ? {} : { status: 'NOT_CONNECTED', scopes: [], connectedAt: null, lastError: null }) },
    });
    await this.audit.record({ userId, action: 'gmail.client_saved', source: 'USER', result: 'SUCCESS' });
    return this.info(userId);
  }

  async removeClient(userId: string): Promise<GmailConnectionInfo> {
    await this.disconnect(userId);
    await this.prisma.platformConnection.deleteMany({ where: { userId, platform: PLATFORM } });
    await this.audit.record({ userId, action: 'gmail.client_removed', source: 'USER', result: 'SUCCESS' });
    return this.info(userId);
  }

  /** Returns Google's consent URL. The browser goes there; Google redirects back to the callback. */
  async start(userId: string): Promise<{ url: string }> {
    const creds = this.read((await this.row(userId))?.encryptedCredentials);
    if (!creds?.clientId) throw new BadRequestException('Save your Google OAuth client ID and secret first.');
    const state = randomToken(32);
    const verifier = randomToken(48);
    await this.prisma.oAuthState.deleteMany({ where: { OR: [{ userId, provider: PLATFORM }, { expiresAt: { lt: new Date() } }] } });
    await this.prisma.oAuthState.create({ data: { userId, provider: PLATFORM, stateHash: sha256(state), encryptedVerifier: encryptSecret(verifier, this.config.credentialsEncryptionKey), expiresAt: new Date(Date.now() + STATE_TTL_MS) } });
    return { url: buildAuthUrl(creds, this.redirectUri, state, verifier) };
  }

  /**
   * Handles Google's redirect. Identifies the user only through the single-use state (the access cookie may
   * have expired while the user was on Google's page). Returns the page to send the browser to.
   */
  async callback(q: { state?: string; code?: string; error?: string }): Promise<string> {
    const done = (result: string, reason?: string) => `/email?gmail=${result}${reason ? `&reason=${encodeURIComponent(reason)}` : ''}`;
    if (!q.state) return done('error', 'Missing state - please start the connection again.');
    const st = await this.prisma.oAuthState.findUnique({ where: { stateHash: sha256(q.state) } });
    if (st) await this.prisma.oAuthState.delete({ where: { id: st.id } }); // single use
    if (!st || st.expiresAt < new Date()) return done('error', 'This connection link expired. Please click Connect again.');
    const userId = st.userId;
    if (st.provider === CALENDAR_PLATFORM) return this.calendarCallback(userId, q, decryptSecret(st.encryptedVerifier, this.config.credentialsEncryptionKey));
    if (st.provider !== PLATFORM) return done('error', 'Unknown connection type.');
    if (q.error) {
      await this.audit.record({ userId, action: 'gmail.connect', source: 'USER', result: 'FAILURE', errorDetails: q.error.slice(0, 100) });
      return done('error', q.error === 'access_denied' ? 'You declined access on Google’s consent screen.' : `Google returned: ${q.error.slice(0, 100)}`);
    }
    if (!q.code) return done('error', 'Google did not return an authorization code.');
    const row = await this.row(userId);
    const creds = this.read(row?.encryptedCredentials);
    if (!creds) return done('error', 'Your OAuth client is no longer saved.');
    try {
      const tokens = await exchangeCode(creds, q.code, decryptSecret(st.encryptedVerifier, this.config.credentialsEncryptionKey), this.redirectUri);
      if (!tokens.refreshToken) return done('error', 'Google did not grant offline access. Remove CareerPilot from your Google account’s third-party access and connect again.');
      const missing = GMAIL_SCOPES.filter((s) => tokens.scopes.length && !tokens.scopes.includes(s));
      if (missing.length) return done('error', 'Please allow both "read" and "send" Gmail permissions on the consent screen.');
      const profile = await gmailProfile(tokens.accessToken);
      await this.prisma.platformConnection.update({
        where: { userId_platform: { userId, platform: PLATFORM } },
        data: {
          status: 'CONNECTED',
          scopes: tokens.scopes.length ? tokens.scopes : GMAIL_SCOPES,
          connectedAt: new Date(),
          lastError: null,
          encryptedCredentials: this.write({ ...creds, refreshToken: tokens.refreshToken, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt, email: profile.emailAddress.toLowerCase() }),
        },
      });
      await this.audit.record({ userId, action: 'gmail.connect', source: 'USER', result: 'SUCCESS', metadata: { email: profile.emailAddress } });
      await this.notifications.create({ userId, type: 'integration', severity: 'SUCCESS', title: 'Gmail connected', body: `Connected as ${profile.emailAddress}. CareerPilot reads job-related emails and sends only the emails you approve.`, link: '/email' });
      return done('connected');
    } catch (e) {
      const message = e instanceof GoogleApiError ? e.message : 'Unexpected error while connecting Gmail.';
      await this.prisma.platformConnection.update({ where: { userId_platform: { userId, platform: PLATFORM } }, data: { status: 'ERROR', lastError: message } });
      await this.audit.record({ userId, action: 'gmail.connect', source: 'USER', result: 'FAILURE', errorDetails: message });
      return done('error', message);
    }
  }

  async disconnect(userId: string): Promise<GmailConnectionInfo> {
    const row = await this.row(userId);
    const creds = this.read(row?.encryptedCredentials);
    if (row && creds) {
      if (creds.refreshToken) await revokeToken(creds.refreshToken);
      await this.prisma.platformConnection.update({ where: { id: row.id }, data: { status: 'NOT_CONNECTED', scopes: [], connectedAt: null, encryptedCredentials: this.write({ clientId: creds.clientId, clientSecret: creds.clientSecret }) } });
      await this.audit.record({ userId, action: 'gmail.disconnect', source: 'USER', result: 'SUCCESS' });
    }
    return this.info(userId);
  }

  /** A valid access token plus the connected address. Refreshes when expired; marks AUTH_REQUIRED when revoked. */
  async session(userId: string): Promise<{ accessToken: string; email: string }> {
    const row = await this.row(userId);
    const creds = this.read(row?.encryptedCredentials);
    if (!row || row.status !== 'CONNECTED' || !creds?.refreshToken || !creds.email) throw new ConflictException('Connect Gmail first on the Email Center page.');
    if (creds.accessToken && creds.expiresAt && creds.expiresAt > Date.now()) return { accessToken: creds.accessToken, email: creds.email };
    try {
      const t = await refreshAccessToken(creds, creds.refreshToken);
      await this.prisma.platformConnection.update({ where: { id: row.id }, data: { encryptedCredentials: this.write({ ...creds, accessToken: t.accessToken, expiresAt: t.expiresAt, refreshToken: t.refreshToken }), lastError: null } });
      return { accessToken: t.accessToken, email: creds.email };
    } catch (e) {
      await this.markError(userId, e);
      throw e instanceof GoogleApiError ? new ConflictException(e.authRequired ? 'Gmail access was revoked or expired. Please reconnect Gmail.' : e.message) : e;
    }
  }

  async markError(userId: string, e: unknown): Promise<void> {
    if (!(e instanceof GoogleApiError)) return;
    await this.prisma.platformConnection.updateMany({ where: { userId, platform: PLATFORM }, data: { status: e.authRequired ? 'AUTH_REQUIRED' : e.status === 429 ? 'RATE_LIMITED' : 'ERROR', lastError: e.message } });
  }

  async markSynced(userId: string): Promise<void> {
    await this.prisma.platformConnection.updateMany({ where: { userId, platform: PLATFORM }, data: { lastSyncAt: new Date(), lastError: null } });
  }

  // ---------------- Google Calendar (same OAuth client, separate consent) ----------------

  async calendarInfo(userId: string): Promise<{ clientConfigured: boolean; connected: boolean; status: string; connectedAt: string | null; lastError: string | null; redirectUri: string }> {
    const [gmailRow, cal] = await Promise.all([this.row(userId), this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: CALENDAR_PLATFORM } } })]);
    return {
      clientConfigured: !!this.read(gmailRow?.encryptedCredentials)?.clientId,
      connected: cal?.status === 'CONNECTED',
      status: cal?.status ?? 'NOT_CONNECTED',
      connectedAt: cal?.connectedAt?.toISOString() ?? null,
      lastError: cal?.lastError ?? null,
      redirectUri: this.redirectUri,
    };
  }

  async startCalendar(userId: string): Promise<{ url: string }> {
    const creds = this.read((await this.row(userId))?.encryptedCredentials);
    if (!creds?.clientId) throw new BadRequestException('Save your Google OAuth client on the Email Center page first (the same client is used for Calendar).');
    const state = randomToken(32);
    const verifier = randomToken(48);
    await this.prisma.oAuthState.deleteMany({ where: { OR: [{ userId, provider: CALENDAR_PLATFORM }, { expiresAt: { lt: new Date() } }] } });
    await this.prisma.oAuthState.create({ data: { userId, provider: CALENDAR_PLATFORM, stateHash: sha256(state), encryptedVerifier: encryptSecret(verifier, this.config.credentialsEncryptionKey), expiresAt: new Date(Date.now() + STATE_TTL_MS) } });
    return { url: buildAuthUrl(creds, this.redirectUri, state, verifier, CALENDAR_SCOPES) };
  }

  private async calendarCallback(userId: string, q: { code?: string; error?: string }, verifier: string): Promise<string> {
    const done = (result: string, reason?: string) => `/interviews/calendar?google=${result}${reason ? `&reason=${encodeURIComponent(reason)}` : ''}`;
    if (q.error) return done('error', q.error === 'access_denied' ? 'You declined access on Google’s consent screen.' : `Google returned: ${q.error.slice(0, 100)}`);
    if (!q.code) return done('error', 'Google did not return an authorization code.');
    const creds = this.read((await this.row(userId))?.encryptedCredentials);
    if (!creds) return done('error', 'Your OAuth client is no longer saved.');
    try {
      const t = await exchangeCode(creds, q.code, verifier, this.redirectUri);
      if (!t.refreshToken) return done('error', 'Google did not grant offline access. Remove CareerPilot from your Google account’s third-party access and connect again.');
      if (t.scopes.length && !CALENDAR_SCOPES.every((s) => t.scopes.includes(s))) return done('error', 'Please allow calendar event access on the consent screen.');
      const enc = this.write({ clientId: creds.clientId, clientSecret: '', refreshToken: t.refreshToken, accessToken: t.accessToken, expiresAt: t.expiresAt });
      await this.prisma.platformConnection.upsert({
        where: { userId_platform: { userId, platform: CALENDAR_PLATFORM } },
        create: { userId, platform: CALENDAR_PLATFORM, status: 'CONNECTED', scopes: CALENDAR_SCOPES, connectedAt: new Date(), encryptedCredentials: enc },
        update: { status: 'CONNECTED', scopes: CALENDAR_SCOPES, connectedAt: new Date(), lastError: null, encryptedCredentials: enc },
      });
      await this.audit.record({ userId, action: 'calendar.connect', source: 'USER', result: 'SUCCESS' });
      return done('connected');
    } catch (e) {
      const message = e instanceof GoogleApiError ? e.message : 'Unexpected error while connecting Google Calendar.';
      await this.audit.record({ userId, action: 'calendar.connect', source: 'USER', result: 'FAILURE', errorDetails: message });
      return done('error', message);
    }
  }

  /** Access token for Calendar (client credentials come from the saved OAuth client). */
  async calendarSession(userId: string): Promise<string> {
    const [gmailRow, cal] = await Promise.all([this.row(userId), this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: CALENDAR_PLATFORM } } })]);
    const client = this.read(gmailRow?.encryptedCredentials);
    const tokens = this.read(cal?.encryptedCredentials);
    if (!cal || cal.status !== 'CONNECTED' || !client?.clientId || !tokens?.refreshToken) throw new ConflictException('Connect Google Calendar first, or download the .ics file instead.');
    if (tokens.accessToken && tokens.expiresAt && tokens.expiresAt > Date.now()) return tokens.accessToken;
    try {
      const t = await refreshAccessToken(client, tokens.refreshToken);
      await this.prisma.platformConnection.update({ where: { id: cal.id }, data: { encryptedCredentials: this.write({ ...tokens, accessToken: t.accessToken, expiresAt: t.expiresAt }), lastError: null } });
      return t.accessToken;
    } catch (e) {
      if (e instanceof GoogleApiError) await this.prisma.platformConnection.update({ where: { id: cal.id }, data: { status: e.authRequired ? 'AUTH_REQUIRED' : 'ERROR', lastError: e.message } });
      throw e instanceof GoogleApiError ? new ConflictException(e.authRequired ? 'Google Calendar access was revoked or expired. Please reconnect.' : e.message) : e;
    }
  }

  async disconnectCalendar(userId: string): Promise<void> {
    const cal = await this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: CALENDAR_PLATFORM } } });
    const tokens = this.read(cal?.encryptedCredentials);
    if (tokens?.refreshToken) await revokeToken(tokens.refreshToken);
    await this.prisma.platformConnection.deleteMany({ where: { userId, platform: CALENDAR_PLATFORM } });
    await this.audit.record({ userId, action: 'calendar.disconnect', source: 'USER', result: 'SUCCESS' });
  }

  async connectedUserIds(): Promise<string[]> {
    const rows = await this.prisma.platformConnection.findMany({ where: { platform: PLATFORM, status: 'CONNECTED' }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }
}
