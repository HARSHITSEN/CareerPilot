import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MenuItem } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { TooltipModule } from 'primeng/tooltip';
import { AuthService } from '../core/auth/auth.service';
import { LayoutService } from '../core/layout/layout.service';
import { NotificationBadgeService } from '../core/notifications/notification-badge.service';
import { ThemeService } from '../core/theme/theme.service';

@Component({
  selector: 'cp-topbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MenuModule, TooltipModule],
  host: { class: 'sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur md:px-6' },
  template: `
    <button type="button" class="lg:hidden -ml-1 grid size-8 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-ink" (click)="layout.openMobile()" aria-label="Open navigation">
      <i class="pi pi-bars" aria-hidden="true"></i>
    </button>

    <div class="min-w-0 flex-1 truncate text-[13px]">
      <span class="text-muted">{{ section() }}</span>
      @if (section()) {
        <span class="mx-1.5 text-faint">/</span>
      }
      <span class="font-medium text-ink">{{ title() }}</span>
    </div>

    <div class="flex items-center gap-1">
      <button type="button" class="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-ink" (click)="theme.toggle()" [pTooltip]="theme.isDark() ? 'Light theme' : 'Dark theme'" tooltipPosition="bottom" [attr.aria-label]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'">
        <i class="pi" [class.pi-sun]="theme.isDark()" [class.pi-moon]="!theme.isDark()" aria-hidden="true"></i>
      </button>
      <a routerLink="/notifications" class="relative grid size-8 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-ink" pTooltip="Notifications" tooltipPosition="bottom" [attr.aria-label]="'Notifications, ' + badge.unread() + ' unread'">
        <i class="pi pi-bell" aria-hidden="true"></i>
        @if (badge.unread() > 0) {
          <span class="absolute right-1 top-1 min-w-4 rounded-full bg-accent px-1 text-center text-[9.5px] font-semibold leading-4 text-white">{{ badge.unread() > 9 ? '9+' : badge.unread() }}</span>
        }
      </a>
      <div class="mx-1 h-5 w-px bg-line" aria-hidden="true"></div>
      <button type="button" class="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-surface-hover" (click)="menu.toggle($event)" aria-haspopup="menu" aria-label="Account menu">
        <span class="grid size-7 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent">{{ auth.initials() || '?' }}</span>
        <span class="hidden max-w-36 truncate text-[13px] font-medium sm:block">{{ auth.user()?.fullName }}</span>
        <i class="pi pi-chevron-down text-[10px] text-muted" aria-hidden="true"></i>
      </button>
      <p-menu #menu [model]="menuItems" [popup]="true" appendTo="body" />
    </div>
  `,
})
export class TopbarComponent {
  readonly title = input('');
  readonly section = input('');
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly layout = inject(LayoutService);
  protected readonly badge = inject(NotificationBadgeService);

  protected readonly menuItems: MenuItem[] = [
    { label: this.auth.user()?.email ?? '', disabled: true, styleClass: 'opacity-70' },
    { separator: true },
    { label: 'Settings', icon: 'pi pi-cog', routerLink: '/settings' },
    { label: 'Privacy & Security', icon: 'pi pi-shield', routerLink: '/privacy' },
    { separator: true },
    { label: 'Sign out', icon: 'pi pi-sign-out', command: () => void this.auth.logout() },
  ];
}
