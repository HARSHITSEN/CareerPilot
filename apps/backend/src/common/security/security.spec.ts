import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomBytes } from 'node:crypto';
import { CsrfGuard } from './csrf.guard';
import { decryptSecret, encryptSecret, randomToken, sha256 } from './crypto.util';

function ctx(method: string, cookie?: string, header?: string): ExecutionContext {
  const req = { method, cookies: cookie ? { cp_csrf: cookie } : {}, header: (n: string) => (n === 'x-csrf-token' ? header : undefined) };
  return { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => null, getClass: () => null } as unknown as ExecutionContext;
}

describe('CsrfGuard', () => {
  const guard = new CsrfGuard({ getAllAndOverride: () => false } as unknown as Reflector);

  it('allows safe methods without a token', () => {
    expect(guard.canActivate(ctx('GET'))).toBe(true);
  });
  it('rejects state-changing requests without a token', () => {
    expect(() => guard.canActivate(ctx('POST'))).toThrow(ForbiddenException);
  });
  it('rejects mismatched tokens', () => {
    expect(() => guard.canActivate(ctx('POST', 'abc', 'abd'))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx('DELETE', 'abc', 'abcd'))).toThrow(ForbiddenException);
  });
  it('accepts matching cookie and header', () => {
    expect(guard.canActivate(ctx('PUT', 'token-123', 'token-123'))).toBe(true);
  });
});

describe('crypto utils', () => {
  const key = randomBytes(32).toString('base64');

  it('round-trips encrypted secrets', () => {
    const enc = encryptSecret('{"refresh_token":"x"}', key);
    expect(enc).not.toContain('refresh_token');
    expect(decryptSecret(enc, key)).toBe('{"refresh_token":"x"}');
  });
  it('detects tampering (GCM auth tag)', () => {
    const buf = Buffer.from(encryptSecret('secret', key), 'base64');
    buf[buf.length - 1] ^= 0xff;
    expect(() => decryptSecret(buf.toString('base64'), key)).toThrow();
  });
  it('rejects wrong-length keys', () => {
    expect(() => encryptSecret('x', randomBytes(16).toString('base64'))).toThrow(/32 bytes/);
  });
  it('produces unique tokens and stable hashes', () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(sha256('a')).toBe(sha256('a'));
    expect(sha256('a')).toHaveLength(64);
  });
});
