import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { UpdateProfileDto } from '../../users/dto/update-profile.dto';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_MSG = 'Dates must be in YYYY-MM format';
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const cleanList = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean))] : value;

export class ExperienceDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(160) company!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(120) location!: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(MONTH, { message: MONTH_MSG }) startDate!: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(MONTH, { message: MONTH_MSG }) endDate!: string | null;
  @IsBoolean() isCurrent!: boolean;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(4000) description!: string | null;
  @Transform(cleanList) @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(600, { each: true }) responsibilities!: string[];
}

export class EducationDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(160) institution!: string;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(120) degree!: string | null;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(120) fieldOfStudy!: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(MONTH, { message: MONTH_MSG }) startDate!: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(MONTH, { message: MONTH_MSG }) endDate!: string | null;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) grade!: string | null;
}

export class ProjectDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(160) name!: string;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(3000) description!: string | null;
  @Transform(cleanList) @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(60, { each: true }) technologies!: string[];
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsUrl({ require_protocol: false }) @MaxLength(500) url!: string | null;
}

export class CertificationDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(160) issuer!: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(MONTH, { message: MONTH_MSG }) issuedAt!: string | null;
  @IsOptional() @Transform(trimOrNull) @ValidateIf((_, v) => v !== null) @IsUrl({ require_protocol: false }) @MaxLength(500) credentialUrl!: string | null;
}

export class SkillDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) name!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) category?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(50) yearsOfExperience?: number | null;
}

export class CandidateProfileUpdateDto {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => UpdateProfileDto) profile?: UpdateProfileDto;
  @IsOptional() @IsArray() @ArrayMaxSize(150) @ValidateNested({ each: true }) @Type(() => SkillDto) skills?: SkillDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ExperienceDto) experiences?: ExperienceDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(15) @ValidateNested({ each: true }) @Type(() => EducationDto) educations?: EducationDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ProjectDto) projects?: ProjectDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CertificationDto) certifications?: CertificationDto[];
  @IsOptional() @IsString() @MaxLength(40) sourceResumeId?: string;
}

// ---------------- Preferences ----------------

const WORK_MODES = ['REMOTE', 'HYBRID', 'ONSITE'] as const;
const EMPLOYMENT = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE'] as const;

function StringList(max = 30, len = 80) {
  return function (target: object, key: string) {
    Transform(cleanList)(target, key);
    IsOptional()(target, key);
    IsArray()(target, key);
    ArrayMaxSize(max)(target, key);
    IsString({ each: true })(target, key);
    MaxLength(len, { each: true })(target, key);
  };
}

export class MatchWeightsDto {
  @IsInt() @Min(0) @Max(100) skills!: number;
  @IsInt() @Min(0) @Max(100) experience!: number;
  @IsInt() @Min(0) @Max(100) responsibilities!: number;
  @IsInt() @Min(0) @Max(100) education!: number;
  @IsInt() @Min(0) @Max(100) location!: number;
  @IsInt() @Min(0) @Max(100) salary!: number;
}

export class JobPreferencesDto {
  @StringList(15) targetTitles?: string[];
  @StringList(40) keywords?: string[];
  @StringList(40, 60) requiredSkills?: string[];
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000) minSalaryLpa?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000) maxSalaryLpa?: number | null;
  @IsOptional() @IsIn(['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD']) currency?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(720) minExperienceMonths?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(720) maxExperienceMonths?: number | null;
  @IsOptional() @IsArray() @IsIn(WORK_MODES, { each: true }) workModes?: (typeof WORK_MODES)[number][];
  @StringList(20) countries?: string[];
  @StringList(30) cities?: string[];
  @IsOptional() @IsArray() @IsIn(EMPLOYMENT, { each: true }) employmentTypes?: (typeof EMPLOYMENT)[number][];
  @StringList(20) industries?: string[];
  @StringList(10, 40) companySizes?: string[];
  @IsOptional() @IsInt() @Min(0) @Max(100) minMatchScore?: number;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => MatchWeightsDto) matchWeights?: MatchWeightsDto;
}

// ---------------- Search presets ----------------

export class JobFiltersDto {
  @StringList(40) keywords?: string[];
  @StringList(15) titles?: string[];
  @StringList(40, 60) skills?: string[];
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(1000) minSalaryLpa?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(1000) maxSalaryLpa?: number | null;
  @IsOptional() @IsIn(['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD']) currency?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(720) minExperienceMonths?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(720) maxExperienceMonths?: number | null;
  @IsOptional() @IsBoolean() fresher?: boolean;
  @IsOptional() @IsArray() @IsIn(WORK_MODES, { each: true }) workModes?: string[];
  @StringList(20) countries?: string[];
  @StringList(30) cities?: string[];
  @IsOptional() @IsBoolean() remoteOnly?: boolean;
  @IsOptional() @IsArray() @IsIn(EMPLOYMENT, { each: true }) employmentTypes?: string[];
  @StringList(20) industries?: string[];
  @StringList(10, 40) companySizes?: string[];
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(90) postedWithinDays?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(100) minMatchScore?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(5) minCompanyRating?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(365) noticePeriodDays?: number | null;
  @IsOptional() @IsArray() @IsIn(['official_site', 'platform_apply', 'email', 'referral'], { each: true }) applicationMethods?: string[];
}

export class SearchPresetDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(['linkedin', 'naukri', 'indeed', 'foundit', 'wellfound', 'glassdoor', 'career_pages']) platform?: string | null;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) query!: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => JobFiltersDto) filters?: JobFiltersDto;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
