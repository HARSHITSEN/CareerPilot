import type { AutomationState, IntegrationStatus } from '@careerpilot/shared-types';
import type { PillTone } from '../../shared/components/status-pill.component';

export const AUTOMATION_STATE: Record<AutomationState, { label: string; tone: PillTone; pulse?: boolean }> = {
  IDLE: { label: 'Idle', tone: 'neutral' },
  RUNNING: { label: 'Running', tone: 'success', pulse: true },
  PAUSED: { label: 'Paused', tone: 'warning' },
  STOPPED: { label: 'Stopped', tone: 'neutral' },
  EMERGENCY_STOPPED: { label: 'Emergency stop', tone: 'danger' },
};

export const INTEGRATION_STATUS: Record<IntegrationStatus, { label: string; tone: PillTone }> = {
  CONNECTED: { label: 'Connected', tone: 'success' },
  NOT_CONNECTED: { label: 'Not connected', tone: 'neutral' },
  AUTH_REQUIRED: { label: 'Authentication required', tone: 'warning' },
  API_UNAVAILABLE: { label: 'API access unavailable', tone: 'danger' },
  RATE_LIMITED: { label: 'Rate limited', tone: 'warning' },
  MANUAL_WORKFLOW: { label: 'Manual workflow', tone: 'info' },
  ERROR: { label: 'Error', tone: 'danger' },
};
