import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ThemeService } from './core/theme/theme.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ToastModule, ConfirmDialogModule],
  template: `
    <router-outlet />
    <p-toast position="bottom-right" [life]="4000" />
    <p-confirmdialog [style]="{ width: '420px' }" />
  `,
})
export class App {
  // Instantiate eagerly so the theme class is kept in sync from startup.
  protected readonly theme = inject(ThemeService);
}
