import { Injectable, signal } from '@angular/core';

const KEY = 'cp-sidebar-collapsed';

/** Sidebar state: collapsed (desktop rail) and mobile drawer open. */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  readonly collapsed = signal<boolean>(read());
  readonly mobileOpen = signal(false);

  toggleCollapsed(): void {
    const v = !this.collapsed();
    this.collapsed.set(v);
    try {
      localStorage.setItem(KEY, String(v));
    } catch {
      /* ignore */
    }
  }

  openMobile(): void {
    this.mobileOpen.set(true);
  }
  closeMobile(): void {
    this.mobileOpen.set(false);
  }
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}
