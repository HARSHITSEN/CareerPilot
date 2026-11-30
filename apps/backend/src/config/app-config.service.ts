import path from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables } from './env.validation';

/** Typed accessor over validated environment variables. */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  private get<K extends keyof EnvironmentVariables>(key: K): EnvironmentVariables[K] {
    return this.config.get(key, { infer: true });
  }

  get isProduction(): boolean {
    return this.get('NODE_ENV') === 'production';
  }
  get nodeEnv(): string {
    return this.get('NODE_ENV');
  }
  get port(): number {
    return Number(this.get('PORT'));
  }
  get appOrigin(): string {
    return this.get('APP_ORIGIN');
  }
  get databaseUrl(): string {
    return this.get('DATABASE_URL');
  }
  get redisUrl(): string | undefined {
    return this.get('REDIS_URL');
  }
  get ollamaBaseUrl(): string | undefined {
    return this.get('OLLAMA_BASE_URL');
  }
  get jwtAccessSecret(): string {
    return this.get('JWT_ACCESS_SECRET');
  }
  get accessTokenTtlSeconds(): number {
    return Number(this.get('ACCESS_TOKEN_TTL_SECONDS'));
  }
  get refreshTokenTtlDays(): number {
    return Number(this.get('REFRESH_TOKEN_TTL_DAYS'));
  }
  get credentialsEncryptionKey(): string {
    return this.get('CREDENTIALS_ENCRYPTION_KEY');
  }
  get registrationMode(): 'single-user' | 'open' {
    return this.get('REGISTRATION_MODE');
  }
  get cookieSecure(): boolean {
    return String(this.get('COOKIE_SECURE')) === 'true';
  }
  get storageDir(): string {
    return this.get('STORAGE_DIR');
  }
  /** Absolute storage root. Relative STORAGE_DIR values resolve from the monorepo root (not the cwd). */
  get storageRoot(): string {
    const dir = this.storageDir;
    return path.isAbsolute(dir) ? dir : path.resolve(__dirname, '..', '..', '..', '..', dir);
  }
}
