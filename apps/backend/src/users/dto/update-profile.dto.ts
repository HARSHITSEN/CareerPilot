import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trimOrNull = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t.length ? t : null;
};

export class UpdateProfileDto {
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Enter a valid phone number' })
  phone?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120)
  currentDesignation?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120)
  targetDesignation?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  totalExperienceMonths?: number | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(160)
  currentCompany?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(160)
  currentLocation?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  noticePeriodDays?: number | null;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/, { message: 'Timezone must be an IANA name such as Asia/Kolkata' })
  timezone?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  currentSalaryLpa?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  expectedSalaryLpa?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  preferredLocations?: string[];

  @IsOptional()
  @IsArray()
  @IsIn(['REMOTE', 'HYBRID', 'ONSITE'], { each: true })
  preferredWorkModes?: ('REMOTE' | 'HYBRID' | 'ONSITE')[];

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(2000)
  careerGoals?: string | null;
}

export class DeleteAccountDto {
  @IsString()
  password!: string;

  @IsString()
  @Matches(/^DELETE$/, { message: 'Type DELETE to confirm' })
  confirmation!: string;
}
