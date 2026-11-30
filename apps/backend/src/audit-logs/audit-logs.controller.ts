import { Controller, Get, Query } from '@nestjs/common';
import type { AuditLogItem, Paginated } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { AuditLogService } from './audit-log.service';

@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly audit: AuditLogService) {}

  @Get()
  list(@CurrentUser() user: AuthContext, @Query() q: PaginationQueryDto): Promise<Paginated<AuditLogItem>> {
    return this.audit.listForUser(user.userId, q.page, q.pageSize);
  }
}
