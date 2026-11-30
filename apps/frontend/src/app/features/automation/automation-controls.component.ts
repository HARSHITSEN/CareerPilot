import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import type { AutomationStatus } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { AutomationApi } from '../../core/api/api.services';
import { errorMessages } from '../../core/http/api-error';

type Cmd = 'start' | 'pause' | 'resume' | 'stop' | 'emergency-stop';

/** START / PAUSE / RESUME / STOP / EMERGENCY STOP. Buttons are enabled only when the backend would accept them. */
@Component({
  selector: 'cp-automation-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, TooltipModule],
  host: { class: 'flex flex-wrap items-center gap-2' },
  template: `
    @let s = status();
    @if (s.state === 'PAUSED') {
      <p-button label="Resume" icon="pi pi-play" size="small" [loading]="busy() === 'resume'" [disabled]="!s.canStart && !resumeReady()" (onClick)="run('resume')" />
    } @else if (s.state === 'RUNNING') {
      <p-button label="Pause" icon="pi pi-pause" size="small" severity="secondary" [loading]="busy() === 'pause'" (onClick)="run('pause')" />
    } @else {
      <span [pTooltip]="startTooltip()" tooltipPosition="top">
        <p-button label="Start automation" icon="pi pi-play" size="small" [loading]="busy() === 'start'" [disabled]="!s.canStart" (onClick)="run('start')" />
      </span>
    }
    @if (s.state === 'RUNNING' || s.state === 'PAUSED') {
      <p-button label="Stop" icon="pi pi-stop" size="small" severity="secondary" [outlined]="true" [loading]="busy() === 'stop'" (onClick)="run('stop')" />
    }
    @if (s.state !== 'EMERGENCY_STOPPED') {
      <p-button label="Emergency stop" icon="pi pi-power-off" size="small" severity="danger" [outlined]="true" [loading]="busy() === 'emergency-stop'" (onClick)="confirmEmergency()" />
    } @else {
      <p-button label="Clear emergency stop" icon="pi pi-unlock" size="small" severity="secondary" [outlined]="true" [loading]="busy() === 'clear'" (onClick)="confirmClear()" />
    }
  `,
})
export class AutomationControlsComponent {
  readonly status = input.required<AutomationStatus>();
  readonly changed = output<AutomationStatus>();

  private readonly api = inject(AutomationApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  protected readonly busy = signal<Cmd | 'clear' | null>(null);

  protected readonly resumeReady = computed(() => this.status().readiness.filter((r) => r.key !== 'emergency').every((r) => r.passed));
  protected readonly startTooltip = computed(() => {
    const failing = this.status().readiness.filter((r) => !r.passed);
    return failing.length ? `Not ready: ${failing.map((f) => f.label).join(', ')}` : '';
  });

  run(cmd: Cmd): void {
    this.busy.set(cmd);
    this.api.command(cmd).subscribe({
      next: (s) => {
        this.busy.set(null);
        this.changed.emit(s);
        this.toast.add({ severity: cmd === 'emergency-stop' ? 'warn' : 'success', summary: cmd === 'emergency-stop' ? 'Emergency stop activated' : `Automation ${cmd === 'start' ? 'started' : cmd + 'd'}` });
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: 'Action not allowed', detail: errorMessages(e).join('\n'), life: 8000 });
      },
    });
  }

  confirmEmergency(): void {
    this.confirm.confirm({
      header: 'Activate emergency stop?',
      message: 'All automation halts immediately. No applications, emails or calendar events will be sent until you clear it.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Stop everything',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () => this.run('emergency-stop'),
    });
  }

  confirmClear(): void {
    this.confirm.confirm({
      header: 'Clear emergency stop?',
      message: 'Automation moves to Stopped. Nothing restarts until you press Start again.',
      icon: 'pi pi-info-circle',
      acceptLabel: 'Clear',
      rejectLabel: 'Cancel',
      acceptButtonProps: { size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () => {
        this.busy.set('clear');
        this.api.clearEmergency().subscribe({
          next: (s) => {
            this.busy.set(null);
            this.changed.emit(s);
            this.toast.add({ severity: 'info', summary: 'Emergency stop cleared' });
          },
          error: (e: unknown) => {
            this.busy.set(null);
            this.toast.add({ severity: 'error', summary: 'Could not clear', detail: errorMessages(e).join(' ') });
          },
        });
      },
    });
  }
}
