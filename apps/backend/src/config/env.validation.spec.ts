import { validateEnv } from './env.validation';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'x'.repeat(40),
  CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('validateEnv', () => {
  it('accepts a valid config and applies defaults', () => {
    const env = validateEnv(base);
    expect(env.REGISTRATION_MODE).toBe('single-user');
    expect(Number(env.PORT)).toBe(3000);
  });
  it('rejects short JWT secrets', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });
  it('rejects placeholder secrets in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', JWT_ACCESS_SECRET: 'replace-with-a-long-random-secret-at-least-32-chars' })).toThrow(/placeholder/);
  });
  it('rejects unknown registration modes', () => {
    expect(() => validateEnv({ ...base, REGISTRATION_MODE: 'everyone' })).toThrow();
  });
});
