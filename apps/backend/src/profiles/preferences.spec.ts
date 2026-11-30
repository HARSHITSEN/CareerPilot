import { SUGGESTED_PRESETS } from './preferences.service';

describe('SUGGESTED_PRESETS', () => {
  it('keeps the exact hiring-post query from the brief', () => {
    expect(SUGGESTED_PRESETS('Angular Developer')[0]!.query).toBe('Angular Developer AND (Hiring OR Requirements)');
  });
  it('adds a senior variant for a plain role', () => {
    expect(SUGGESTED_PRESETS('Angular Developer').map((p) => p.name)).toContain('Senior Angular Developer - hiring');
  });
  it('never doubles seniority for an already-senior role', () => {
    const names = SUGGESTED_PRESETS('Senior Angular Developer').map((p) => p.name).join(' | ');
    expect(names).not.toMatch(/Senior Senior/);
    expect(names).toContain('Angular Developer - hiring');
  });
});
