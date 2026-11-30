import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { AuthUser, RegistrationInfo, SessionInfo } from '@careerpilot/shared-types';
import { AppConfigService } from '../config/app-config.service';
import { randomToken, sha256 } from '../common/security/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PasswordService } from './password.service';
import { ClientInfo, IssuedTokens, TokenService } from './token.service';
import { ChangePasswordDto, LoginDto, PasswordResetConfirmDto, SignupDto } from './dto/auth.dto';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

type UserRow = { id: string; email: string; emailVerifiedAt: Date | null; onboardingCompletedAt: Date | null; createdAt: Date; profile: { fullName: string } | null };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfigService,
  ) {}

  async registrationInfo(): Promise<RegistrationInfo> {
    const mode = this.config.registrationMode;
    if (mode === 'open') return { mode, signupAllowed: true };
    const users = await this.prisma.user.count({ where: { deletedAt: null } });
    return { mode, signupAllowed: users === 0 };
  }

  async signup(dto: SignupDto, client: ClientInfo): Promise<{ user: AuthUser; tokens: IssuedTokens }> {
    const reg = await this.registrationInfo();
    if (!reg.signupAllowed) {
      await this.audit.record({ action: 'auth.signup', source: 'USER', result: 'BLOCKED', errorDetails: 'single-user mode: account already exists', ipAddress: client.ipAddress });
      throw new ForbiddenException('This is a single-user installation and an account already exists. Sign in instead.');
    }
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await this.passwords.hash(dto.password);
    // User + default profile/config are created atomically.
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        profile: { create: { fullName: dto.fullName } },
        automationConfig: { create: {} },
        jobPreference: { create: {} },
      },
      include: { profile: { select: { fullName: true } } },
    });

    await this.audit.record({ userId: user.id, action: 'auth.signup', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
    await this.notifications.create({
      userId: user.id,
      type: 'welcome',
      severity: 'SUCCESS',
      title: 'Welcome to CareerPilot',
      body: 'Your workspace is ready. Next: upload your resume and set your career preferences.',
      link: '/profile',
    });
    const tokens = await this.tokens.issueForNewLogin(user, client);
    return { user: toAuthUser(user), tokens };
  }

  async login(dto: LoginDto, client: ClientInfo): Promise<{ user: AuthUser; tokens: IssuedTokens }> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email }, include: { profile: { select: { fullName: true } } } });
    if (!user || user.deletedAt) {
      await this.passwords.verifyAgainstDummy(dto.password);
      await this.audit.record({ action: 'auth.login', source: 'USER', result: 'FAILURE', errorDetails: 'unknown email', ipAddress: client.ipAddress });
      throw new UnauthorizedException('Invalid email or password');
    }
    const ok = await this.passwords.verify(user.passwordHash, dto.password);
    if (!ok) {
      await this.audit.record({ userId: user.id, action: 'auth.login', source: 'USER', result: 'FAILURE', errorDetails: 'wrong password', ipAddress: client.ipAddress });
      throw new UnauthorizedException('Invalid email or password');
    }
    const tokens = await this.tokens.issueForNewLogin(user, client);
    await this.audit.record({ userId: user.id, action: 'auth.login', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
    return { user: toAuthUser(user), tokens };
  }

  async refresh(rawRefreshToken: string | undefined, client: ClientInfo): Promise<IssuedTokens> {
    if (!rawRefreshToken) throw new UnauthorizedException('No session');
    return this.tokens.rotate(rawRefreshToken, client);
  }

  async logout(userId: string, sessionId: string, client: ClientInfo): Promise<void> {
    await this.tokens.revokeFamilyOf(sessionId, 'logout');
    await this.audit.record({ userId, action: 'auth.logout', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: { profile: { select: { fullName: true } } } });
    if (!user) throw new UnauthorizedException();
    return toAuthUser(user);
  }

  /**
   * Always resolves without revealing whether the email exists.
   * No email integration exists yet (Gmail arrives in Phase 7), so outside production the
   * reset link is written to the backend console. Returns the raw token only for tests.
   */
  async requestPasswordReset(email: string, client: ClientInfo): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) {
      await this.audit.record({ action: 'auth.password_reset_requested', source: 'USER', result: 'FAILURE', errorDetails: 'unknown email', ipAddress: client.ipAddress });
      return null;
    }
    // Invalidate earlier outstanding tokens.
    await this.prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    const raw = randomToken(32);
    await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) } });
    await this.audit.record({ userId: user.id, action: 'auth.password_reset_requested', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
    if (!this.config.isProduction && this.config.nodeEnv !== 'test') {
      this.logger.warn(`Password reset link (valid 30 min, local delivery only): ${this.config.appOrigin}/reset-password?token=${raw}`);
    }
    return raw;
  }

  async confirmPasswordReset(dto: PasswordResetConfirmDto, client: ClientInfo): Promise<void> {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(dto.token) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('This reset link is invalid or has expired. Request a new one.');
    }
    const passwordHash = await this.passwords.hash(dto.newPassword);
    const consumed = await this.prisma.passwordResetToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: new Date() } });
    if (consumed.count === 0) throw new BadRequestException('This reset link has already been used.');
    await this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await this.tokens.revokeAllForUser(record.userId, 'password_reset');
    await this.audit.record({ userId: record.userId, action: 'auth.password_reset_completed', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
    await this.notifications.create({ userId: record.userId, type: 'security', severity: 'WARNING', title: 'Password changed', body: 'Your password was reset and all sessions were signed out.' });
  }

  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto, client: ClientInfo): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
      await this.audit.record({ userId, action: 'auth.password_change', source: 'USER', result: 'FAILURE', errorDetails: 'wrong current password', ipAddress: client.ipAddress });
      throw new BadRequestException('Current password is incorrect');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.passwords.hash(dto.newPassword) } });
    await this.tokens.revokeAllForUser(userId, 'password_change', sessionId);
    await this.audit.record({ userId, action: 'auth.password_change', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress });
  }

  /** One row per login (session family): the newest live member represents it. */
  async listSessions(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const current = await this.prisma.session.findUnique({ where: { id: currentSessionId }, select: { familyId: true } });
    const live = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    const families = new Map<string, (typeof live)[number]>();
    for (const s of live) if (!families.has(s.familyId)) families.set(s.familyId, s);
    return [...families.values()].map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      current: s.familyId === current?.familyId,
    }));
  }

  async revokeSessionForUser(userId: string, sessionId: string, client: ClientInfo): Promise<void> {
    const s = await this.prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!s) throw new BadRequestException('Session not found');
    await this.tokens.revokeFamilyOf(s.id, 'user_revoked');
    await this.audit.record({ userId, action: 'auth.session_revoked', source: 'USER', result: 'SUCCESS', ipAddress: client.ipAddress, metadata: { sessionId } });
  }
}

export function toAuthUser(u: UserRow): AuthUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.profile?.fullName ?? '',
    emailVerified: !!u.emailVerifiedAt,
    onboardingCompleted: !!u.onboardingCompletedAt,
    createdAt: u.createdAt.toISOString(),
  };
}
