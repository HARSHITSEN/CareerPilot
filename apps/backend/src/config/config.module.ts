import path from 'node:path';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfigService } from './app-config.service';
import { validateEnv } from './env.validation';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      // Single .env at the monorepo root. Real env vars take precedence.
      envFilePath: [path.resolve(__dirname, '../../../../.env'), path.resolve(process.cwd(), '../../.env')],
      ignoreEnvFile: process.env['NODE_ENV'] === 'test',
      validate: validateEnv,
      cache: true,
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
