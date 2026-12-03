import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import type { AdzunaKeyStatus, FeedProviderKey, AssistedPresetLinks, AssistedSearchLink, DiscoveryRunResult, JobDetail, JobFeedInfo, JobFilters, JobListItem, JobMatchResult, Paginated } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { JobFiltersDto } from '../profiles/dto/candidate-profile.dto';
import { AdzunaKeyService } from './adzuna-key.service';
import { DiscoveryService } from './discovery.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);
const PLATFORMS = ['linkedin', 'naukri', 'indeed', 'foundit', 'glassdoor', 'wellfound'] as const;

class AddFeedDto {
  @IsOptional() @IsIn(['GREENHOUSE', 'LEVER', 'ASHBY', 'REMOTIVE', 'ADZUNA']) provider?: FeedProviderKey;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(300) token!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) label?: string;
}

class AdzunaKeyDto {
  @Transform(trim) @IsString() @MinLength(4) @MaxLength(64) appId!: string;
  @Transform(trim) @IsString() @MinLength(8) @MaxLength(128) appKey!: string;
}

class UpdateFeedDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) label?: string;
}

class RunDto {
  @IsOptional() @IsString({ each: true }) feedIds?: string[];
}

class ImportUrlDto {
  @Transform(trim) @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(2000) url!: string;
}

class JobListQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(40) source?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) minScore?: number;
  @IsOptional() @IsIn(['REMOTE', 'HYBRID', 'ONSITE']) workMode?: 'REMOTE' | 'HYBRID' | 'ONSITE';
  @IsOptional() @Transform(bool) @IsBoolean() shortlisted?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) postedWithinDays?: number;
  @IsOptional() @IsIn(['score', 'recent']) sort?: 'score' | 'recent';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

class UpdateJobDto {
  @IsOptional() @IsBoolean() shortlisted?: boolean;
}

class QuickSearchDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(300) query!: string;
  @IsOptional() @IsIn(PLATFORMS) platform?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => JobFiltersDto) filters?: JobFiltersDto;
}

class AssistedQuery {
  @IsOptional() @IsIn(PLATFORMS) platform?: string;
}

@Controller()
export class DiscoveryController {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly adzuna: AdzunaKeyService,
  ) {}

  // ---- Adzuna API key (the user's own free key; never returned)
  @Get('discovery/adzuna-key')
  adzunaKey(@CurrentUser() u: AuthContext): Promise<AdzunaKeyStatus> {
    return this.adzuna.status(u.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('discovery/adzuna-key')
  saveAdzunaKey(@CurrentUser() u: AuthContext, @Body() dto: AdzunaKeyDto): Promise<AdzunaKeyStatus> {
    return this.adzuna.save(u.userId, dto);
  }

  @Delete('discovery/adzuna-key')
  removeAdzunaKey(@CurrentUser() u: AuthContext): Promise<AdzunaKeyStatus> {
    return this.adzuna.remove(u.userId);
  }

  // ---- automatic sources
  @Get('discovery/feeds')
  feeds(@CurrentUser() u: AuthContext): Promise<JobFeedInfo[]> {
    return this.discovery.listFeeds(u.userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('discovery/feeds')
  addFeed(@CurrentUser() u: AuthContext, @Body() dto: AddFeedDto): Promise<JobFeedInfo> {
    return this.discovery.addFeed(u.userId, dto);
  }

  @Patch('discovery/feeds/:id')
  updateFeed(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: UpdateFeedDto): Promise<JobFeedInfo> {
    return this.discovery.updateFeed(u.userId, id, dto);
  }

  @Delete('discovery/feeds/:id')
  @HttpCode(204)
  async deleteFeed(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    await this.discovery.deleteFeed(u.userId, id);
  }

  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @Post('discovery/run')
  @HttpCode(200)
  run(@CurrentUser() u: AuthContext, @Body() dto: RunDto): Promise<DiscoveryRunResult> {
    return this.discovery.run(u.userId, { feedIds: dto.feedIds });
  }

  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('discovery/import-url')
  importUrl(@CurrentUser() u: AuthContext, @Body() dto: ImportUrlDto): Promise<JobMatchResult> {
    return this.discovery.importUrl(u.userId, dto.url);
  }

  // ---- assisted search (LinkedIn, Naukri, ...)
  @Get('discovery/assisted')
  assisted(@CurrentUser() u: AuthContext, @Query() q: AssistedQuery): Promise<AssistedPresetLinks[]> {
    return this.discovery.assistedLinks(u.userId, q.platform);
  }

  @Post('discovery/assisted/quick')
  @HttpCode(200)
  quick(@Body() dto: QuickSearchDto): AssistedSearchLink[] {
    // workModes are validated against REMOTE/HYBRID/ONSITE by the DTO
    return this.discovery.quickLinks(dto.query, (dto.filters ?? {}) as Partial<JobFilters>, dto.platform);
  }

  @Post('discovery/assisted/:presetId/opened')
  @HttpCode(204)
  async opened(@CurrentUser() u: AuthContext, @Param('presetId') presetId: string): Promise<void> {
    await this.discovery.markPresetOpened(u.userId, presetId);
  }

  // ---- unified jobs feed
  @Get('jobs')
  list(@CurrentUser() u: AuthContext, @Query() q: JobListQueryDto): Promise<Paginated<JobListItem>> {
    return this.discovery.list(u.userId, q);
  }

  @Get('jobs/:id')
  detail(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<JobDetail> {
    return this.discovery.detail(u.userId, id);
  }

  @Patch('jobs/:id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: UpdateJobDto): Promise<JobDetail> {
    return this.discovery.update(u.userId, id, dto);
  }
}
