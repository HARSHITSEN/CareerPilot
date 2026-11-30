import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';

@Component({
  selector: 'cp-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, EmptyStateComponent],
  template: `
    <div class="grid min-h-[60vh] place-items-center">
      <cp-empty-state icon="pi pi-compass" title="Page not found" message="The page you're looking for doesn't exist or has moved.">
        <p-button label="Go to dashboard" size="small" routerLink="/dashboard" />
      </cp-empty-state>
    </div>
  `,
})
export class NotFoundComponent {}
