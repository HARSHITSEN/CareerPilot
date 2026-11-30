import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { JobMatchResult } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { MatchingService } from './matching.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class AnalyzeJobDto {
  @IsString() @MinLength(80, { message: 'Paste the full job description (at least a few sentences).' }) @MaxLength(30_000) description!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) company?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) location?: string;
  @IsOptional() @Transform(trim) @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(1000) url?: string;
  /** Where the pasted job came from (e.g. a LinkedIn post) - used for platform performance analytics. */
  @IsOptional() @IsIn(['manual', 'linkedin', 'naukri', 'indeed', 'foundit', 'wellfound', 'glassdoor']) source?: 'manual' | 'linkedin' | 'naukri' | 'indeed' | 'foundit' | 'wellfound' | 'glassdoor';
}

class ListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) minScore?: number;
}

@Controller('matching')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get()
  list(@CurrentUser() u: AuthContext, @Query() q: ListQuery): Promise<JobMatchResult[]> {
    return this.matching.list(u.userId, { minScore: q.minScore });
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('analyze')
  analyze(@CurrentUser() u: AuthContext, @Body() dto: AnalyzeJobDto): Promise<JobMatchResult> {
    return this.matching.analyze(u.userId, dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('recompute')
  @HttpCode(200)
  recompute(@CurrentUser() u: AuthContext): Promise<{ updated: number }> {
    return this.matching.recomputeAll(u.userId);
  }

  @Get(':jobId')
  get(@CurrentUser() u: AuthContext, @Param('jobId') jobId: string): Promise<JobMatchResult> {
    return this.matching.get(u.userId, jobId);
  }

  @Post(':jobId/rescore')
  @HttpCode(200)
  rescore(@CurrentUser() u: AuthContext, @Param('jobId') jobId: string): Promise<JobMatchResult> {
    return this.matching.computeMatch(u.userId, jobId);
  }

  @Delete(':jobId')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthContext, @Param('jobId') jobId: string): Promise<void> {
    await this.matching.remove(u.userId, jobId);
  }
}
