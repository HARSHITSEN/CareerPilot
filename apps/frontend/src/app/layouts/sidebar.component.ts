import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TooltipModule } from 'primeng/tooltip';
import { CURRENT_PHASE, NAV_SECTIONS } from '../core/navigation/nav.config';
import { LayoutService } from '../core/layout/layout.service';

@Component({
  selector: 'cp-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, TooltipModule],
  host: { class: 'flex h-full flex-col bg-surface border-r border-line' },
  template: `
    <div class="flex h-14 shrink-0 items-center gap-2.5 px-4 border-b border-line">
      <a routerLink="/dashboard" class="flex items-center gap-2.5 min-w-0" (click)="navigate.emit()" aria-label="CareerPilot home">
        <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-white" aria-hidden="true">
          <svg viewBox="0 0 32 32" class="size-4"><path d="M9 21.5 16 8l7 13.5-7-3.2z" fill="currentColor" /></svg>
        </span>
        @if (!collapsed()) {
          <span class="truncate text-[14px] font-semibold tracking-[-0.01em]">CareerPilot</span>
          <span class="rounded border border-line px-1 text-[10px] font-medium text-muted">AI</span>
        }
      </a>
    </div>

    <nav class="cp-scroll-thin flex-1 overflow-y-auto px-2 py-3" aria-label="Main">
      @for (section of sections; track section.label) {
        <div class="mb-4">
          @if (!collapsed()) {
            <div class="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">{{ section.label }}</div>
          } @else {
            <div class="mx-3 mb-2 border-t border-line first:hidden"></div>
          }
          <ul class="space-y-px">
            @for (item of section.items; track item.path) {
              <li>
                <a
                  [routerLink]="'/' + item.path"
                  routerLinkActive="!bg-surface-hover !text-ink [&_i]:!text-accent"
                  [routerLinkActiveOptions]="{ exact: true }"
                  (click)="navigate.emit()"
                  [pTooltip]="collapsed() ? item.label + (item.phase > current ? ' (planned)' : '') : undefined"
                  tooltipPosition="right"
                  class="group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-ink-2 transition-colors hover:bg-surface-hover hover:text-ink"
                  [class.justify-center]="collapsed()"
                >
                  <i [class]="item.icon" class="text-[14px] text-muted group-hover:text-ink-2" aria-hidden="true"></i>
                  @if (!collapsed()) {
                    <span class="flex-1 truncate">{{ item.label }}</span>
                    @if (item.phase > current) {
                      <span class="text-[10px] font-medium text-faint" [attr.aria-label]="'planned for phase ' + item.phase">P{{ item.phase }}</span>
                    }
                  }
                </a>
              </li>
            }
          </ul>
        </div>
      }
    </nav>

    <div class="hidden lg:block shrink-0 border-t border-line p-2">
      <button
        type="button"
        (click)="layout.toggleCollapsed()"
        class="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[12.5px] text-muted hover:bg-surface-hover hover:text-ink"
        [class.justify-center]="collapsed()"
        [attr.aria-label]="collapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
      >
        <i class="pi text-[12px]" [class.pi-angle-double-left]="!collapsed()" [class.pi-angle-double-right]="collapsed()" aria-hidden="true"></i>
        @if (!collapsed()) {
          <span>Collapse</span>
        }
      </button>
    </div>
  `,
})
export class SidebarComponent {
  readonly collapsed = input(false);
  readonly navigate = output<void>();
  protected readonly layout = inject(LayoutService);
  protected readonly sections = NAV_SECTIONS;
  protected readonly current = CURRENT_PHASE;
}
