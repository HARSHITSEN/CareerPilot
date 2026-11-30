import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import type { AiStatus } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { AiService } from './ai.service';

class AiSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(120) chatModel?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(120) embeddingModel?: string | null;
}

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status(@CurrentUser() u: AuthContext, @Query('refresh') refresh?: string): Promise<AiStatus> {
    return this.ai.status(u.userId, refresh === 'true');
  }

  @Put('settings')
  settings(@CurrentUser() u: AuthContext, @Body() dto: AiSettingsDto): Promise<AiStatus> {
    return this.ai.updateSettings(u.userId, dto);
  }
}
