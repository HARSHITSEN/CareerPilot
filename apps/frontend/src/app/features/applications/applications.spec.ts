import { APPLICATION_STAGES } from '@careerpilot/shared-types';
import { BOARD_COLUMNS, MANUAL_STAGES, STAGE_META } from '../../core/api/applications.api';

describe('application stage config', () => {
  it('labels every stage', () => {
    for (const s of APPLICATION_STAGES) expect(STAGE_META[s]?.label, s).toBeTruthy();
  });

  it('places every stage in exactly one board column', () => {
    for (const s of APPLICATION_STAGES) {
      expect(BOARD_COLUMNS.filter((c) => c.stages.includes(s)).length, s).toBe(1);
    }
  });

  it('never lets the user put an application back into the approval queue by hand', () => {
    expect(MANUAL_STAGES).not.toContain('AWAITING_APPROVAL');
    expect(MANUAL_STAGES).toContain('APPLIED');
  });
});
