import { Body, Controller, Delete, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import type { OptimizerReport, ResumeVersionInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { renderVersionText, ResumeOptimizerService } from './resume-optimizer.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

class AnalyzeDto {
  @IsOptional() @IsString() @MaxLength(40) jobId?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(40) @MaxLength(30_000) description?: string;
}

class VersionDto {
  @IsOptional() @IsString() @MaxLength(40) jobId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) label?: string;
}

@Controller()
export class ResumeOptimizerController {
  constructor(private readonly optimizer: ResumeOptimizerService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('resume-optimizer/analyze')
  @HttpCode(200)
  analyze(@CurrentUser() u: AuthContext, @Body() dto: AnalyzeDto): Promise<OptimizerReport> {
    return this.optimizer.analyze(u.userId, dto);
  }

  @Get('resume-versions')
  list(@CurrentUser() u: AuthContext): Promise<ResumeVersionInfo[]> {
    return this.optimizer.listVersions(u.userId);
  }

  @Post('resume-versions')
  create(@CurrentUser() u: AuthContext, @Body() dto: VersionDto): Promise<ResumeVersionInfo> {
    return this.optimizer.createVersion(u.userId, dto);
  }

  @Get('resume-versions/:id')
  get(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ResumeVersionInfo> {
    return this.optimizer.getVersion(u.userId, id);
  }

  @Get('resume-versions/:id/text')
  async text(@CurrentUser() u: AuthContext, @Param('id') id: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    const v = await this.optimizer.getVersion(u.userId, id);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${v.label.replace(/[^\w .-]+/g, '_')}.txt"`);
    return renderVersionText(v.content);
  }

  @Delete('resume-versions/:id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    await this.optimizer.deleteVersion(u.userId, id);
  }
}
