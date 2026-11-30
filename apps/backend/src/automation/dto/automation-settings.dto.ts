import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import type { ApplicationMode } from '@careerpilot/shared-types';
import { INTEGRATION_CATALOG } from '../../integrations/integration-catalog';

const PLATFORM_KEYS = INTEGRATION_CATALOG.filter((e) => e.category === 'job_platform').map((e) => e.key);

export class UpdateAutomationSettingsDto {
  @IsOptional()
  @IsIn(['AUTOMATIC', 'APPROVAL_REQUIRED', 'MANUAL'])
  applicationMode?: ApplicationMode;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  searchFrequencyHours?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  dailyApplicationLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(250)
  weeklyApplicationLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  minMatchScore?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  minVerificationConfidence?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  minSalaryLpa?: number | null;

  @IsOptional()
  @IsArray()
  @IsIn(PLATFORM_KEYS, { each: true })
  preferredPlatforms?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  locationRestrictions?: string[];

  @IsOptional()
  @IsBoolean()
  emailRequiresApproval?: boolean;

  @IsOptional()
  @IsBoolean()
  calendarRequiresApproval?: boolean;
}

export class ClearEmergencyDto {
  @IsIn(['CONFIRM'])
  confirmation!: 'CONFIRM';
}
