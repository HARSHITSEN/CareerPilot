import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { NotificationsApi } from '../api/api.services';

/** Unread notification count for the topbar; polled while the shell is open. */
@Injectable({ providedIn: 'root' })
export class NotificationBadgeService {
  private readonly api = inject(NotificationsApi);
  readonly unread = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  start(destroyRef: DestroyRef): void {
    this.refresh();
    this.timer ??= setInterval(() => this.refresh(), 60_000);
    destroyRef.onDestroy(() => {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    });
  }

  refresh(): void {
    this.api.list(1, 1).subscribe({ next: (r) => this.unread.set(r.unread), error: () => undefined });
  }
}
