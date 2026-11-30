import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfigService } from '../config/app-config.service';
import { randomToken, sha256 } from '../common/security/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit-logs/audit-log.service';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  email: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  refreshExpiresAt: Date;
}

export interface ClientInfo {
  userAgent?: string | null;
  ipAddress?: string | null;
}

/**
 * Short-lived JWT access tokens + opaque, rotating refresh tokens stored hashed.
 * Presenting an already-rotated refresh token is treated as theft: the whole
 * session family is revoked.
 */
@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async issueForNewLogin(user: { id: string; email: string }, client: ClientInfo): Promise<IssuedTokens> {
    const familyId = randomToken(16);
    return this.createSession(user, familyId, client);
  }

  async rotate(rawRefreshToken: string, client: ClientInfo): Promise<IssuedTokens> {
    const hash = sha256(rawRefreshToken);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: hash }, include: { user: true } });
    if (!session) throw new UnauthorizedException('Invalid session');

    if (session.revokedAt) {
      if (session.revokedReason === 'rotated') {
        // Reuse of a rotated token => likely stolen. Kill the whole family.
        await this.prisma.session.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'reuse_detected' },
        });
        await this.audit.record({
          userId: session.userId,
          action: 'auth.refresh_token_reuse_detected',
          source: 'SYSTEM',
          result: 'BLOCKED',
          ipAddress: client.ipAddress,
          metadata: { familyId: session.familyId },
        });
        this.logger.warn(`Refresh token reuse detected for user ${session.userId}; session family revoked`);
      }
      throw new UnauthorizedException('Session revoked');
    }
    if (session.expiresAt < new Date() || session.user.deletedAt) {
      throw new UnauthorizedException('Session expired');
    }

    // Atomically mark the old token rotated; guards against two concurrent refreshes both succeeding.
    const marked = await this.prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'rotated' },
    });
    if (marked.count === 0) throw new UnauthorizedException('Session revoked');

    return this.createSession(session.user, session.familyId, client);
  }

  async revokeSession(sessionId: string, reason: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
  }

  /** Revoking by family covers the current refresh token and all its predecessors. */
  async revokeFamilyOf(sessionId: string, reason: string): Promise<void> {
    const s = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { familyId: true } });
    if (!s) return;
    await this.prisma.session.updateMany({ where: { familyId: s.familyId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
  }

  async revokeAllForUser(userId: string, reason: string, exceptFamilyOfSessionId?: string): Promise<void> {
    let exceptFamily: string | undefined;
    if (exceptFamilyOfSessionId) {
      exceptFamily = (await this.prisma.session.findUnique({ where: { id: exceptFamilyOfSessionId }, select: { familyId: true } }))?.familyId;
    }
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptFamily ? { NOT: { familyId: exceptFamily } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    return this.jwt.verifyAsync<AccessTokenPayload>(token, {
      secret: this.config.jwtAccessSecret,
      algorithms: ['HS256'],
      issuer: 'careerpilot',
      audience: 'careerpilot-web',
    });
  }

  /** True when the session behind an access token is still live (logout must take effect immediately). */
  async isSessionActive(sessionId: string): Promise<boolean> {
    const s = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { familyId: true, expiresAt: true } });
    if (!s || s.expiresAt < new Date()) return false;
    // The access token's sid may point at a rotated predecessor; the family must still have a live member.
    const live = await this.prisma.session.count({ where: { familyId: s.familyId, revokedAt: null, expiresAt: { gt: new Date() } } });
    return live > 0;
  }

  private async createSession(user: { id: string; email: string }, familyId: string, client: ClientInfo): Promise<IssuedTokens> {
    const refreshToken = randomToken(48);
    const refreshExpiresAt = new Date(Date.now() + this.config.refreshTokenTtlDays * 86_400_000);
    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        familyId,
        refreshTokenHash: sha256(refreshToken),
        userAgent: client.userAgent?.slice(0, 300) ?? null,
        ipAddress: client.ipAddress ?? null,
        expiresAt: refreshExpiresAt,
      },
    });
    const payload: AccessTokenPayload = { sub: user.id, sid: session.id, email: user.email };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.jwtAccessSecret,
      expiresIn: this.config.accessTokenTtlSeconds,
      algorithm: 'HS256',
      issuer: 'careerpilot',
      audience: 'careerpilot-web',
    });
    return { accessToken, refreshToken, sessionId: session.id, refreshExpiresAt };
  }
}
