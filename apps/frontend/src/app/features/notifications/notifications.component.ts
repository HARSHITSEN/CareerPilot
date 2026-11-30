import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { NotificationItem } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { FormsModule } from '@angular/forms';
import { NotificationsApi } from '../../core/api/api.services';
import { errorMessage } from '../../core/http/api-error';
import { NotificationBadgeService } from '../../core/notifications/notification-badge.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { RelativeTimePipe } from '../../shared/pipes/relative-time.pipe';

const SEVERITY_ICON: Record<NotificationItem['severity'], string> = {
  INFO: 'pi pi-info-circle text-info',
  SUCCESS: 'pi pi-check-circle text-success',
  WARNING: 'pi pi-exclamation-triangle text-warning',
  ERROR: 'pi pi-times-circle text-danger',
};

@Component({
  selector: 'cp-notifications',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, ButtonModule, MessageModule, SelectButtonModule, PageHeaderComponent, EmptyStateComponent, RelativeTimePipe],
  template: `
    <cp-page-header title="Notifications" subtitle="Updates from the career agent and your account.">
      <p-button label="Mark all read" icon="pi pi-check" size="small" severity="secondary" [outlined]="true" [disabled]="unread() === 0" (onClick)="markAll()" />
    </cp-page-header>

    <div class="mb-4 flex items-center justify-between">
      <p-selectbutton [options]="filters" [(ngModel)]="filter" (onChange)="load(1)" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" aria-label="Filter notifications" />
      <span class="text-[12px] text-muted">{{ unread() }} unread</span>
    </div>

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full" [text]="error()!" />
    }

    <section class="cp-card overflow-hidden" aria-label="Notification list">
      @if (loading() && !items().length) {
        @for (n of [1, 2, 3]; track n) {
          <div class="border-b border-line p-4"><div class="cp-shimmer h-10 w-full"></div></div>
        }
      } @else {
        <ul class="divide-y divide-line">
          @for (n of items(); track n.id) {
            <li class="flex gap-3 px-5 py-4 transition-colors" [class.bg-accent-soft]="!n.readAt">
              <i [class]="icon(n)" class="mt-0.5" aria-hidden="true"></i>
              <div class="min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-3">
                  <span class="text-[13px] font-medium">{{ n.title }}<span class="sr-only">{{ n.readAt ? '' : ' (unread)' }}</span></span>
                  <time class="shrink-0 text-[11.5px] text-faint" [attr.datetime]="n.createdAt">{{ n.createdAt | relativeTime }}</time>
                </div>
                <p class="mt-0.5 text-[12.5px] text-muted">{{ n.body }}</p>
                <div class="mt-2 flex gap-3 text-[12px]">
                  @if (n.link) {
                    <a [routerLink]="n.link" class="text-accent hover:underline" (click)="markRead(n)">Open</a>
                  }
                  @if (!n.readAt) {
                    <button type="button" class="text-muted hover:text-ink" (click)="markRead(n)">Mark as read</button>
                  }
                </div>
              </div>
            </li>
          } @empty {
            <li><cp-empty-state icon="pi pi-bell" [title]="filter === 'unread' ? 'You\\'re all caught up' : 'No notifications yet'" message="The agent will notify you about approvals, recruiter replies and interviews." /></li>
          }
        </ul>
        @if (total() > items().length) {
          <div class="border-t border-line p-3 text-center">
            <p-button label="Load more" size="small" severity="secondary" [text]="true" [loading]="loading()" (onClick)="load(page() + 1)" />
          </div>
        }
      }
    </section>
  `,
})
export class NotificationsComponent implements OnInit {
  private readonly api = inject(NotificationsApi);
  private readonly badge = inject(NotificationBadgeService);
  private readonly toast = inject(MessageService);

  protected readonly filters = [
    { label: 'All', value: 'all' },
    { label: 'Unread', value: 'unread' },
  ];
  protected filter: 'all' | 'unread' = 'all';
  protected readonly items = signal<NotificationItem[]>([]);
  protected readonly total = signal(0);
  protected readonly unread = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load(1);
  }

  load(page: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list(page, 20, this.filter === 'unread').subscribe({
      next: (r) => {
        this.items.set(page === 1 ? r.items : [...this.items(), ...r.items]);
        this.total.set(r.total);
        this.unread.set(r.unread);
        this.page.set(page);
        this.badge.unread.set(r.unread);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.error.set(errorMessage(e));
        this.loading.set(false);
      },
    });
  }

  markRead(n: NotificationItem): void {
    if (n.readAt) return;
    this.api.markRead(n.id).subscribe({
      next: () => {
        this.items.update((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
        this.unread.update((u) => Math.max(0, u - 1));
        this.badge.unread.set(this.unread());
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  markAll(): void {
    this.api.markAllRead().subscribe({
      next: () => this.load(1),
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  protected icon(n: NotificationItem): string {
    return SEVERITY_ICON[n.severity];
  }
}
