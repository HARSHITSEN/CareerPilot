import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { AdzunaKeyStatus } from '@careerpilot/shared-types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { decryptSecret, encryptSecret } from '../common/security/crypto.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { type AdzunaKey, fetchFeed } from './feeds';
import { SafeFetchError } from './safe-fetch';

const PLATFORM = 'adzuna';

/**
 * The user's own free Adzuna API key (developer.adzuna.com). Stored AES-256-GCM encrypted in PlatformConnection,
 * verified with one test search before it is saved, and never returned by the API (only the last 4 characters of the app ID).
 */
@Injectable()
export class AdzunaKeyService {
  private readonly logger = new Logger(AdzunaKeyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditLogService,
  ) {}

  async key(userId: string): Promise<AdzunaKey | null> {
    const row = await this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: PLATFORM } } });
    if (!row?.encryptedCredentials) return null;
    try {
      return JSON.parse(decryptSecret(row.encryptedCredentials, this.config.credentialsEncryptionKey)) as AdzunaKey;
    } catch {
      this.logger.warn('Stored Adzuna key could not be decrypted (encryption key changed?)');
      return null;
    }
  }

  async status(userId: string): Promise<AdzunaKeyStatus> {
    const k = await this.key(userId);
    return { configured: !!k, appIdHint: k ? `…${k.appId.slice(-4)}` : null };
  }

  async save(userId: string, input: AdzunaKey): Promise<AdzunaKeyStatus> {
    const key = { appId: input.appId.trim(), appKey: input.appKey.trim() };
    if (!/^[\w-]{4,64}$/.test(key.appId) || !/^[\w-]{8,128}$/.test(key.appKey)) throw new BadRequestException('That does not look like an Adzuna app ID and key - copy both from developer.adzuna.com → Dashboard.');
    try {
      await fetchFeed('ADZUNA', 'developer', { adzuna: key });
    } catch (e) {
      throw new BadRequestException(e instanceof SafeFetchError ? `Adzuna did not accept this key: ${e.message}` : 'Could not reach Adzuna to check this key.');
    }
    const encrypted = encryptSecret(JSON.stringify(key), this.config.credentialsEncryptionKey);
    await this.prisma.platformConnection.upsert({
      where: { userId_platform: { userId, platform: PLATFORM } },
      create: { userId, platform: PLATFORM, status: 'CONNECTED', encryptedCredentials: encrypted, connectedAt: new Date() },
      update: { status: 'CONNECTED', encryptedCredentials: encrypted, connectedAt: new Date(), lastError: null },
    });
    await this.audit.record({ userId, action: 'adzuna.key_saved', source: 'USER', result: 'SUCCESS', metadata: { appIdHint: key.appId.slice(-4) } });
    return this.status(userId);
  }

  async remove(userId: string): Promise<AdzunaKeyStatus> {
    await this.prisma.platformConnection.deleteMany({ where: { userId, platform: PLATFORM } });
    await this.audit.record({ userId, action: 'adzuna.key_removed', source: 'USER', result: 'SUCCESS', metadata: {} });
    return this.status(userId);
  }
}
