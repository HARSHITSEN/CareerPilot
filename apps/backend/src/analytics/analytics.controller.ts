import { Controller, Get } from '@nestjs/common';
import type { DashboardSummary } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() u: AuthContext): Promise<DashboardSummary> {
    return this.analytics.summary(u.userId);
  }
}
