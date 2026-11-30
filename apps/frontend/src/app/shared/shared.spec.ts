import { FormControl, FormGroup } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { safeReturnUrl } from '../features/auth/login.component';
import { errorMessages } from '../core/http/api-error';
import { fieldError, matchControl, passwordStrength } from './forms/validation';
import { RelativeTimePipe } from './pipes/relative-time.pipe';

describe('safeReturnUrl (open-redirect protection)', () => {
  it.each([
    ['/automation', '/automation'],
    ['/jobs?x=1', '/jobs?x=1'],
    [undefined, '/dashboard'],
    ['https://evil.example', '/dashboard'],
    ['//evil.example', '/dashboard'],
    ['/\\evil.example', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
  ])('%s -> %s', (input, expected) => {
    expect(safeReturnUrl(input as string | undefined)).toBe(expected);
  });
});

describe('form validation', () => {
  it('passwordStrength mirrors the backend rule', () => {
    expect(passwordStrength(new FormControl('CorrectHorse42'))).toBeNull();
    expect(passwordStrength(new FormControl('short1'))).toEqual({ weakPassword: true });
    expect(passwordStrength(new FormControl('onlyletterslong'))).toEqual({ weakPassword: true });
    expect(passwordStrength(new FormControl('1234567890123'))).toEqual({ weakPassword: true });
    expect(passwordStrength(new FormControl(''))).toBeNull(); // required handles empty
  });

  it('matchControl compares against a sibling', () => {
    const g = new FormGroup({ a: new FormControl('x'), b: new FormControl('y', matchControl('a')) });
    g.controls.b.updateValueAndValidity();
    expect(g.controls.b.errors).toEqual({ mismatch: true });
    g.controls.b.setValue('x');
    expect(g.controls.b.errors).toBeNull();
  });

  it('fieldError only reports after interaction or submit', () => {
    const c = new FormControl('', { validators: [(x) => (x.value ? null : { required: true })] });
    expect(fieldError(c)).toBeNull();
    expect(fieldError(c, true)).toBe('This field is required');
    c.markAsTouched();
    expect(fieldError(c)).toBe('This field is required');
  });
});

describe('errorMessages', () => {
  it('handles network, rate-limit, API and unknown errors', () => {
    expect(errorMessages(new HttpErrorResponse({ status: 0 }))[0]).toMatch(/Cannot reach/);
    expect(errorMessages(new HttpErrorResponse({ status: 429 }))[0]).toMatch(/Too many/);
    expect(errorMessages(new HttpErrorResponse({ status: 400, error: { message: ['a', 'b'] } }))).toEqual(['a', 'b']);
    expect(errorMessages(new HttpErrorResponse({ status: 409, error: { message: 'conflict' } }))).toEqual(['conflict']);
    expect(errorMessages(new Error('x'), 'fallback')).toEqual(['fallback']);
  });
});

describe('RelativeTimePipe', () => {
  const pipe = new RelativeTimePipe();
  const now = new Date('2026-11-29T12:00:00Z').getTime();
  it('formats past and future times', () => {
    expect(pipe.transform('2026-11-29T11:59:30Z', now)).toBe('just now');
    expect(pipe.transform('2026-11-29T11:55:00Z', now)).toBe('5 minutes ago');
    expect(pipe.transform('2026-11-28T12:00:00Z', now)).toBe('yesterday');
    expect(pipe.transform('2026-12-01T12:00:00Z', now)).toBe('in 2 days');
    expect(pipe.transform(null, now)).toBe('—');
  });
});
