import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { DrawerModule } from 'primeng/drawer';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LayoutService } from '../core/layout/layout.service';
import { NotificationBadgeService } from '../core/notifications/notification-badge.service';
import { SidebarComponent } from './sidebar.component';
import { TopbarComponent } from './topbar.component';

@Component({
  selector: 'cp-app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, SidebarComponent, TopbarComponent, DrawerModule],
  template: `
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">Skip to content</a>
    <div class="flex h-dvh overflow-hidden">
      <!-- Desktop sidebar -->
      <aside
        class="hidden lg:block shrink-0 transition-[width] duration-200 ease-out"
        [style.width]="layout.collapsed() ? 'var(--cp-sidebar-w-collapsed)' : 'var(--cp-sidebar-w)'"
      >
        <cp-sidebar [collapsed]="layout.collapsed()" />
      </aside>

      <!-- Mobile drawer -->
      <p-drawer [visible]="layout.mobileOpen()" (visibleChange)="!$event && layout.closeMobile()" position="left" [showCloseIcon]="false" styleClass="!w-[264px] !border-0" [modal]="true">
        <ng-template #headless>
          <cp-sidebar (navigate)="layout.closeMobile()" />
        </ng-template>
      </p-drawer>

      <div class="flex min-w-0 flex-1 flex-col">
        <cp-topbar [title]="title()" [section]="section()" />
        <main id="main" class="cp-scroll-thin min-h-0 flex-1 overflow-y-auto" tabindex="-1">
          <div class="cp-content mx-auto w-full max-w-[1320px]">
            <router-outlet />
          </div>
        </main>
      </div>
    </div>
  `,
})
export class AppShellComponent {
  protected readonly layout = inject(LayoutService);
  protected readonly title = signal('');
  protected readonly section = signal('');

  constructor() {
    const router = inject(Router);
    const route = inject(ActivatedRoute);
    const destroyRef = inject(DestroyRef);
    inject(NotificationBadgeService).start(destroyRef);

    const update = () => {
      let r = route.snapshot;
      while (r.firstChild) r = r.firstChild;
      this.title.set((r.data['navLabel'] as string) ?? '');
      this.section.set((r.data['navSection'] as string) ?? '');
    };
    update();
    router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(destroyRef)).subscribe(() => {
      update();
      this.layout.closeMobile();
      document.getElementById('main')?.scrollTo({ top: 0 });
    });
  }
}
