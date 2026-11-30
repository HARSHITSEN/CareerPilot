import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  configureApp(app);
  const config = app.get(AppConfigService);
  // Bind to loopback only: public access goes through Cloudflare Tunnel, never an open port.
  await app.listen(config.port, '127.0.0.1');
  Logger.log(`CareerPilot API listening on http://127.0.0.1:${config.port}/api (${config.nodeEnv})`, 'Bootstrap');
}

bootstrap().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error('Fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
