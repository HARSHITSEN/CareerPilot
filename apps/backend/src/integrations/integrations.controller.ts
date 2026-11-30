import { Controller, Get } from '@nestjs/common';
import type { IntegrationInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { IntegrationsService } from './integrations.service';

@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  list(@CurrentUser() user: AuthContext): Promise<IntegrationInfo[]> {
    return this.integrations.list(user.userId);
  }
}
