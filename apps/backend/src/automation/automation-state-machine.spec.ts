import type { AutomationState } from '@careerpilot/shared-types';
import { allowedCommands, AutomationCommand, nextState } from './automation-state-machine';

const STATES: AutomationState[] = ['IDLE', 'RUNNING', 'PAUSED', 'STOPPED', 'EMERGENCY_STOPPED'];

describe('automation state machine', () => {
  it.each<[AutomationState, AutomationCommand, AutomationState | null]>([
    ['IDLE', 'start', 'RUNNING'],
    ['STOPPED', 'start', 'RUNNING'],
    ['RUNNING', 'start', null],
    ['RUNNING', 'pause', 'PAUSED'],
    ['PAUSED', 'resume', 'RUNNING'],
    ['IDLE', 'pause', null],
    ['IDLE', 'resume', null],
    ['RUNNING', 'stop', 'STOPPED'],
    ['PAUSED', 'stop', 'STOPPED'],
    ['IDLE', 'stop', null],
    ['EMERGENCY_STOPPED', 'start', null],
    ['EMERGENCY_STOPPED', 'resume', null],
    ['EMERGENCY_STOPPED', 'clear_emergency', 'STOPPED'],
    ['RUNNING', 'clear_emergency', null],
  ])('%s --%s--> %s', (from, cmd, to) => {
    expect(nextState(from, cmd)).toBe(to);
  });

  it('emergency stop is accepted from every state', () => {
    for (const s of STATES) expect(nextState(s, 'emergency_stop')).toBe('EMERGENCY_STOPPED');
  });

  it('cannot leave emergency stop except by explicit clear', () => {
    expect(allowedCommands('EMERGENCY_STOPPED').sort()).toEqual(['clear_emergency', 'emergency_stop']);
  });
});
