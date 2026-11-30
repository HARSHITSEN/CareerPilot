import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, Equals, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import type { CompanyDetail, CompanySummary, JobVerificationInfo, NegotiationAdvice, SalaryMarketStats, TakeHomeResult, VerificationStatus } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { CompanyService } from './company.service';
import { SalaryService } from './salary.service';
import { VerificationService } from './verification.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const STATUSES = ['VERIFIED', 'LIKELY_ACTIVE', 'NEEDS_VERIFICATION', 'SUSPICIOUS', 'EXPIRED', 'CLOSED'] as const;
const HTTP_URL = { require_protocol: true, protocols: ['http', 'https'] };

class StatusQuery {
  @IsOptional() @IsIn(STATUSES) status?: VerificationStatus;
}
class OverrideDto {
  @IsIn(STATUSES) status!: VerificationStatus;
  @Transform(trim) @IsString() @MinLength(5, { message: 'Explain why (at least 5 characters).' }) @MaxLength(500) reason!: string;
  @Equals(true, { message: 'Confirm the override.' }) confirm!: boolean;
}
class ResearchDto {
  @IsOptional() @Transform(trim) @IsUrl(HTTP_URL) @MaxLength(300) website?: string;
}
class ReviewDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) source!: string;
  @Transform(trim) @IsUrl(HTTP_URL, { message: 'Add the link to the source.' }) @MaxLength(1000) sourceUrl!: string;
  @IsOptional() @IsIn(['review', 'culture', 'work_life', 'management', 'growth', 'risk']) category?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(5) rating?: number | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) summary?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(30) sourceDate?: string | null;
}
class SalaryPointDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) role!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(1000) minLpa?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(1000) maxLpa?: number | null;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) source!: string;
  @Transform(trim) @IsUrl(HTTP_URL, { message: 'Add the link to the source.' }) @MaxLength(1000) sourceUrl!: string;
}
class MarketQuery {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) role?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(50) experienceYears?: number;
}
class TakeHomeDto {
  @IsNumber() @Min(0) @Max(1000) ctcLpa!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) variablePercent?: number;
  @IsOptional() @IsNumber() @Min(10) @Max(100) basicPercent?: number;
  @IsOptional() @IsBoolean() employerPfInCtc?: boolean;
  @IsOptional() @IsBoolean() pfCapped?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(5000) professionalTaxAnnual?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000) otherDeductionsAnnual?: number;
}
class OfferDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) label!: string;
  @IsNumber() @Min(0) @Max(1000) ctcLpa!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) variablePercent?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000) joiningBonus?: number;
  @IsOptional() @IsString() @MaxLength(300) notes?: string;
}
class CompareDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => OfferDto) offers!: OfferDto[];
  @IsOptional() @IsNumber() @Min(10) @Max(100) basicPercent?: number;
  @IsOptional() @IsBoolean() pfCapped?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(5000) professionalTaxAnnual?: number;
}
class NegotiateDto {
  @IsNumber() @Min(0.5) @Max(1000) offerLpa!: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(1000) competingOfferLpa?: number | null;
  @IsOptional() @IsString() @MaxLength(40) jobId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) company?: string;
}

@Controller()
export class IntelligenceController {
  constructor(
    private readonly verification: VerificationService,
    private readonly companies: CompanyService,
    private readonly salary: SalaryService,
  ) {}

  // ---- verification
  @Get('verification')
  list(@CurrentUser() u: AuthContext, @Query() q: StatusQuery): Promise<JobVerificationInfo[]> {
    return this.verification.list(u.userId, q.status);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('verification/run')
  @HttpCode(200)
  runAll(@CurrentUser() u: AuthContext) {
    return this.verification.verifyPending(u.userId);
  }

  @Get('jobs/:id/verification')
  async latest(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<JobVerificationInfo | null> {
    return this.verification.latest(u.userId, id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('jobs/:id/verify')
  @HttpCode(200)
  verify(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<JobVerificationInfo> {
    return this.verification.verifyJob(u.userId, id, { checkUrl: true });
  }

  @Post('jobs/:id/verification/override')
  @HttpCode(200)
  override(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: OverrideDto): Promise<JobVerificationInfo> {
    return this.verification.override(u.userId, id, dto.status, dto.reason);
  }

  // ---- companies
  @Get('companies')
  companiesList(@CurrentUser() u: AuthContext): Promise<CompanySummary[]> {
    return this.companies.list(u.userId);
  }

  @Get('companies/:id')
  company(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<CompanyDetail> {
    return this.companies.detail(u.userId, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('companies/:id/research')
  @HttpCode(200)
  research(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: ResearchDto): Promise<CompanyDetail> {
    return this.companies.research(u.userId, id, dto);
  }

  @Post('companies/:id/reviews')
  addReview(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: ReviewDto): Promise<CompanyDetail> {
    return this.companies.addReview(u.userId, id, dto);
  }

  @Delete('companies/:id/reviews/:reviewId')
  deleteReview(@CurrentUser() u: AuthContext, @Param('id') id: string, @Param('reviewId') reviewId: string): Promise<CompanyDetail> {
    return this.companies.deleteReview(u.userId, id, reviewId);
  }

  @Post('companies/:id/salaries')
  addSalary(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: SalaryPointDto): Promise<CompanyDetail> {
    return this.companies.addSalary(u.userId, id, dto);
  }

  @Delete('companies/:id/salaries/:salaryId')
  deleteSalary(@CurrentUser() u: AuthContext, @Param('id') id: string, @Param('salaryId') salaryId: string): Promise<CompanyDetail> {
    return this.companies.deleteSalary(u.userId, id, salaryId);
  }

  // ---- salary
  @Get('salary/market')
  market(@CurrentUser() u: AuthContext, @Query() q: MarketQuery): Promise<SalaryMarketStats> {
    return this.salary.market(u.userId, q.role, q.experienceYears ?? null);
  }

  @Post('salary/take-home')
  @HttpCode(200)
  takeHome(@Body() dto: TakeHomeDto): TakeHomeResult {
    return this.salary.takeHome(dto);
  }

  @Post('salary/compare')
  @HttpCode(200)
  compare(@Body() dto: CompareDto) {
    const { offers, ...base } = dto;
    return this.salary.compare(offers, base);
  }

  @Post('salary/negotiate')
  @HttpCode(200)
  negotiate(@CurrentUser() u: AuthContext, @Body() dto: NegotiateDto): Promise<NegotiationAdvice> {
    return this.salary.negotiate(u.userId, dto);
  }
}
