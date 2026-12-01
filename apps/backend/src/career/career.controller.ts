import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import type { AnalyticsReport, LearningWeekInfo, ReferralInfo, ReferralSearchInfo, ReferralStatus, SkillGapReport } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { CareerService } from './career.service';
import { InsightsService } from './insights.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const STATUSES: ReferralStatus[] = ['IDENTIFIED', 'MESSAGE_DRAFTED', 'REQUESTED', 'RESPONDED', 'REFERRED', 'DECLINED'];

class RoadmapDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsString({ each: true }) @MaxLength(60, { each: true }) skills!: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(40) hoursPerWeek?: number;
}

class ItemDto {
  @IsBoolean() done!: boolean;
}

class ReferralDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) contactName?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(160) contactTitle?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsUrl({ require_protocol: true, protocols: ['https', 'http'] }) @MaxLength(500) profileUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(80) source?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsString() @MaxLength(4000) notes?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsString() @MaxLength(4000) messageDraft?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) jobId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(160) companyName?: string | null;
  @IsOptional() @IsIn(STATUSES) status?: ReferralStatus;
}

class CreateReferralDto extends ReferralDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) declare contactName: string;
}

@Controller()
export class CareerController {
  constructor(
    private readonly career: CareerService,
    private readonly insights: InsightsService,
  ) {}

  // ----- skill gaps & learning -----
  @Get('career/skill-gaps')
  gaps(@CurrentUser() u: AuthContext): Promise<SkillGapReport> {
    return this.career.analyzeGaps(u.userId);
  }

  @Get('career/roadmap')
  roadmap(@CurrentUser() u: AuthContext): Promise<LearningWeekInfo[]> {
    return this.career.roadmap(u.userId);
  }

  @Post('career/roadmap')
  createRoadmap(@CurrentUser() u: AuthContext, @Body() dto: RoadmapDto): Promise<LearningWeekInfo[]> {
    return this.career.createRoadmap(u.userId, dto.skills, dto.hoursPerWeek);
  }

  @Patch('career/roadmap/:weekId/items/:itemId')
  toggle(@CurrentUser() u: AuthContext, @Param('weekId') weekId: string, @Param('itemId') itemId: string, @Body() dto: ItemDto): Promise<LearningWeekInfo> {
    return this.career.toggleItem(u.userId, weekId, itemId, dto.done);
  }

  @Delete('career/roadmap/:weekId')
  @HttpCode(204)
  deleteWeek(@CurrentUser() u: AuthContext, @Param('weekId') weekId: string): Promise<void> {
    return this.career.deleteWeek(u.userId, weekId);
  }

  // ----- referrals -----
  @Get('referrals')
  referrals(@CurrentUser() u: AuthContext): Promise<ReferralInfo[]> {
    return this.career.referrals(u.userId);
  }

  @Get('referrals/search')
  search(@CurrentUser() u: AuthContext, @Query('jobId') jobId: string): Promise<ReferralSearchInfo> {
    return this.career.referralSearch(u.userId, String(jobId ?? ''));
  }

  @Post('referrals')
  create(@CurrentUser() u: AuthContext, @Body() dto: CreateReferralDto): Promise<ReferralInfo> {
    return this.career.createReferral(u.userId, dto);
  }

  @Patch('referrals/:id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: ReferralDto): Promise<ReferralInfo> {
    return this.career.updateReferral(u.userId, id, dto);
  }

  @Post('referrals/:id/draft')
  @HttpCode(200)
  draft(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ReferralInfo> {
    return this.career.draftReferral(u.userId, id);
  }

  @Delete('referrals/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.career.deleteReferral(u.userId, id);
  }

  // ----- analytics -----
  @Get('analytics/report')
  report(@CurrentUser() u: AuthContext): Promise<AnalyticsReport> {
    return this.insights.report(u.userId);
  }

  @Get('analytics/report.csv')
  async csv(@CurrentUser() u: AuthContext, @Res({ passthrough: true }) res: Response): Promise<string> {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="careerpilot-analytics-${new Date().toISOString().slice(0, 10)}.csv"`);
    return this.insights.csv(u.userId);
  }
}
