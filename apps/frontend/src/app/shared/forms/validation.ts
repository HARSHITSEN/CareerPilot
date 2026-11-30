import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Mirrors the backend rule: 10-128 chars with at least one letter and one number. */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{10,128}$/;

export const passwordStrength: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = (c.value as string | null) ?? '';
  if (!v) return null;
  return PASSWORD_PATTERN.test(v) ? null : { weakPassword: true };
};

export function matchControl(otherName: string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const other = c.parent?.get(otherName);
    return other && c.value !== other.value ? { mismatch: true } : null;
  };
}

const MESSAGES: Record<string, (e: unknown) => string> = {
  required: () => 'This field is required',
  email: () => 'Enter a valid email address',
  minlength: (e) => `Must be at least ${(e as { requiredLength: number }).requiredLength} characters`,
  maxlength: (e) => `Must be at most ${(e as { requiredLength: number }).requiredLength} characters`,
  weakPassword: () => 'Use 10+ characters with at least one letter and one number',
  mismatch: () => 'Passwords do not match',
  min: (e) => `Must be at least ${(e as { min: number }).min}`,
  max: (e) => `Must be at most ${(e as { max: number }).max}`,
  pattern: () => 'Invalid format',
};

/** First error message for a control, only once the user has interacted with it. */
export function fieldError(c: AbstractControl | null, submitted = false): string | null {
  if (!c || !c.errors || !(c.touched || c.dirty || submitted)) return null;
  const [key, value] = Object.entries(c.errors)[0]!;
  return MESSAGES[key]?.(value) ?? 'Invalid value';
}
