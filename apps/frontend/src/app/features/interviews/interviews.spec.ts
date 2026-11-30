import { formatInZone, utcToZoned, zonedToUtc } from '../../core/api/interviews.api';

describe('interview time zones', () => {
  it('converts wall time in a zone to UTC and back', () => {
    expect(zonedToUtc('2026-12-08T15:00', 'Asia/Kolkata')).toBe('2026-12-08T09:30:00.000Z');
    expect(zonedToUtc('2026-07-01T09:00', 'America/New_York')).toBe('2026-07-01T13:00:00.000Z');
    expect(utcToZoned('2026-12-08T09:30:00.000Z', 'Asia/Kolkata')).toBe('2026-12-08T15:00');
  });
  it('formats in the interview time zone', () => {
    expect(formatInZone('2026-12-08T09:30:00.000Z', 'Asia/Kolkata')).toMatch(/3:00\s?pm/i);
  });
});
