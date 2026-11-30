import type { AutomationState } from '@careerpilot/shared-types';

export type AutomationCommand = 'start' | 'pause' | 'resume' | 'stop' | 'emergency_stop' | 'clear_emergency';

/**
 * Deterministic automation lifecycle. Kept free of I/O so it can be unit tested exhaustively.
 *   IDLE/STOPPED --start--> RUNNING --pause--> PAUSED --resume--> RUNNING
 *   RUNNING/PAUSED --stop--> STOPPED
 *   any --emergency_stop--> EMERGENCY_STOPPED --clear_emergency--> STOPPED
 */
const TRANSITIONS: Record<AutomationCommand, Partial<Record<AutomationState, AutomationState>>> = {
  start: { IDLE: 'RUNNING', STOPPED: 'RUNNING' },
  pause: { RUNNING: 'PAUSED' },
  resume: { PAUSED: 'RUNNING' },
  stop: { RUNNING: 'STOPPED', PAUSED: 'STOPPED' },
  emergency_stop: { IDLE: 'EMERGENCY_STOPPED', RUNNING: 'EMERGENCY_STOPPED', PAUSED: 'EMERGENCY_STOPPED', STOPPED: 'EMERGENCY_STOPPED', EMERGENCY_STOPPED: 'EMERGENCY_STOPPED' },
  clear_emergency: { EMERGENCY_STOPPED: 'STOPPED' },
};

/** Commands that put automation into an active state and therefore require readiness. */
export const REQUIRES_READINESS: ReadonlySet<AutomationCommand> = new Set(['start', 'resume']);

export function nextState(current: AutomationState, command: AutomationCommand): AutomationState | null {
  return TRANSITIONS[command][current] ?? null;
}

export function allowedCommands(current: AutomationState): AutomationCommand[] {
  return (Object.keys(TRANSITIONS) as AutomationCommand[]).filter((c) => nextState(current, c) !== null);
}
