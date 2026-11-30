import { plainToInstance, Transform } from 'class-transformer';
import { IsBooleanString, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, Min, MinLength, validateSync } from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: 'development' | 'production' | 'test' = 'development';

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsUrl({ require_tld: false, require_protocol: true })
  APP_ORIGIN = 'http://localhost:4200';

  @IsString()
  DATABASE_URL!: string;

  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  OLLAMA_BASE_URL?: string;

  @IsString()
  @MinLength(32, { message: 'JWT_ACCESS_SECRET must be at least 32 characters' })
  JWT_ACCESS_SECRET!: string;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(60)
  @Max(3600)
  ACCESS_TOKEN_TTL_SECONDS = 900;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(90)
  REFRESH_TOKEN_TTL_DAYS = 30;

  @IsString()
  @MinLength(40, { message: 'CREDENTIALS_ENCRYPTION_KEY must be a base64-encoded 32-byte key' })
  CREDENTIALS_ENCRYPTION_KEY!: string;

  @IsIn(['single-user', 'open'])
  REGISTRATION_MODE: 'single-user' | 'open' = 'single-user';

  @IsBooleanString()
  COOKIE_SECURE = 'false';

  @IsString()
  STORAGE_DIR = './storage';
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: false });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors.flatMap((e) => Object.values(e.constraints ?? {})).join('\n  - ');
    throw new Error(`Invalid environment configuration:\n  - ${details}`);
  }
  const placeholder = /replace-with|change-me/i;
  if (validated.NODE_ENV === 'production') {
    for (const key of ['JWT_ACCESS_SECRET', 'CREDENTIALS_ENCRYPTION_KEY'] as const) {
      if (placeholder.test(validated[key])) {
        throw new Error(`${key} still contains the placeholder value from .env.example`);
      }
    }
  }
  return validated;
}
