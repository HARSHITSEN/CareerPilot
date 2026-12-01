import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { AutomationModule } from './automation/automation.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { CsrfGuard } from './common/security/csrf.guard';
import { AppConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfilesModule } from './profiles/profiles.module';
import { ResumesModule } from './resumes/resumes.module';
import { UsersModule } from './users/users.module';
import { AiModule } from './ai/ai.module';
import { JobSourcesModule } from './job-sources/job-sources.module';
import { JobMatchingModule } from './job-matching/job-matching.module';
import { ResumeOptimizerModule } from './resume-optimizer/resume-optimizer.module';
import { DiscoveryModule } from './job-sources/discovery.module';
import { IntelligenceModule } from './job-intelligence/intelligence.module';
import { ApplicationsModule } from './applications/applications.module';
import { EmailModule } from './email/email.module';
import { InterviewsModule } from './interviews/interviews.module';
import { CareerModule } from './career/career.module';

@Module({
  imports: [
    AppConfigModule,
    // Global default: 120 requests/minute per client. Auth routes tighten this further.
    ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }], skipIf: () => process.env['DISABLE_RATE_LIMIT'] === 'true' }),
    PrismaModule,
    AuditLogsModule,
    NotificationsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    IntegrationsModule,
    AutomationModule,
    AnalyticsModule,
    ResumesModule,
    ProfilesModule,
    AiModule,
    JobSourcesModule,
    JobMatchingModule,
    ResumeOptimizerModule,
    DiscoveryModule,
    IntelligenceModule,
    ApplicationsModule,
    EmailModule,
    InterviewsModule,
    CareerModule,
  ],
  providers: [
    // Order matters: rate limit -> CSRF -> authentication.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
