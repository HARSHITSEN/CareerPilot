import { addDays, bucketScores, startOfWeek, weeklySeries } from './analytics.service';

describe('analytics helpers', () => {
  it('startOfWeek returns Monday 00:00 UTC', () => {
    expect(startOfWeek(new Date('2026-11-29T15:00:00Z')).toISOString()).toBe('2026-11-23T00:00:00.000Z'); // Sunday -> Monday before
    expect(startOfWeek(new Date('2026-11-23T00:00:00Z')).toISOString()).toBe('2026-11-23T00:00:00.000Z');
  });

  it('weeklySeries zero-fills and buckets dates', () => {
    const since = new Date('2026-11-02T00:00:00Z');
    const series = weeklySeries([new Date('2026-11-03T10:00:00Z'), new Date('2026-11-08T23:00:00Z'), new Date('2026-11-17T00:00:00Z'), new Date('2025-01-01')], since, 4);
    expect(series.map((p) => p.value)).toEqual([2, 0, 1, 0]);
    expect(series[0]!.weekStart).toBe('2026-11-02');
    expect(series[3]!.weekStart).toBe(addDays(since, 21).toISOString().slice(0, 10));
  });

  it('bucketScores places boundaries correctly', () => {
    expect(bucketScores([0, 39, 40, 59, 60, 74, 75, 89, 90, 100]).map((b) => b.count)).toEqual([2, 2, 2, 2, 2]);
    expect(bucketScores([]).every((b) => b.count === 0)).toBe(true);
  });
});
