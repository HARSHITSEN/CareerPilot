import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import TestAgent from 'supertest/lib/agent';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createTestApp(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  if (process.env['NODE_ENV'] !== 'test' || !process.env['DATABASE_URL']?.includes('_test')) {
    throw new Error('E2E tests must run via `npm run test:e2e` against the test database');
  }
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  // Reference catalogs (seeded at startup) are kept; everything user-related is wiped.
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'JobSource')`;
  if (tables.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} CASCADE`);
  }
}

/** A cookie-persisting client that automatically echoes the CSRF cookie as a header. */
export class Client {
  readonly agent: TestAgent;
  csrf = '';

  constructor(app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  async init(): Promise<this> {
    const res = await this.agent.get('/api/auth/csrf').expect(200);
    this.captureCsrf(res.headers['set-cookie']);
    return this;
  }

  captureCsrf(setCookie: string | string[] | undefined): void {
    const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
    const c = list.find((x) => x.startsWith('cp_csrf='));
    if (c) this.csrf = c.split(';')[0]!.slice('cp_csrf='.length);
  }

  async send(method: 'post' | 'put' | 'patch' | 'delete', url: string, body?: object) {
    const res = await this.agent[method](url).set('X-CSRF-Token', this.csrf).send(body ?? {});
    this.captureCsrf(res.headers['set-cookie']);
    return res;
  }

  get(url: string) {
    return this.agent.get(url);
  }

  async signup(email: string, password = 'CorrectHorse42', fullName = 'Test User') {
    return this.send('post', '/api/auth/signup', { email, password, fullName });
  }
}
