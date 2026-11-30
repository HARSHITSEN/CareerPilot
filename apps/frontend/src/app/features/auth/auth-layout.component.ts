import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from '../../core/theme/theme.service';

@Component({
  selector: 'cp-auth-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: `
    <div class="min-h-dvh grid lg:grid-cols-[1fr_480px] xl:grid-cols-[1fr_540px]">
      <section class="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-line bg-surface p-12">
        <div class="flex items-center gap-2.5">
          <span class="grid size-8 place-items-center rounded-lg bg-accent text-white" aria-hidden="true">
            <svg viewBox="0 0 32 32" class="size-4"><path d="M9 21.5 16 8l7 13.5-7-3.2z" fill="currentColor" /></svg>
          </span>
          <span class="text-[15px] font-semibold tracking-[-0.01em]">CareerPilot AI</span>
        </div>

        <div class="max-w-md">
          <h2 class="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em]">Fewer, better applications.<br /><span class="text-muted">More interviews.</span></h2>
          <ul class="mt-8 space-y-4 text-[13.5px] text-ink-2">
            @for (p of points; track p.title) {
              <li class="flex gap-3">
                <i [class]="p.icon" class="mt-0.5 text-accent" aria-hidden="true"></i>
                <div>
                  <div class="font-medium text-ink">{{ p.title }}</div>
                  <div class="text-muted">{{ p.body }}</div>
                </div>
              </li>
            }
          </ul>
        </div>

        <div class="flex items-center gap-2 text-[12px] text-faint">
          <i class="pi pi-lock text-[11px]" aria-hidden="true"></i>
          Runs on your computer. Your resume and data stay local.
        </div>

        <!-- subtle grid backdrop -->
        <div class="pointer-events-none absolute inset-0 -z-0 opacity-[0.35] [mask-image:radial-gradient(ellipse_at_70%_40%,black,transparent_70%)]" aria-hidden="true">
          <svg class="h-full w-full text-line" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0v32" fill="none" stroke="currentColor" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        </div>
      </section>

      <section class="relative flex flex-col items-center justify-center px-4 py-10 sm:px-10">
        <button type="button" class="absolute right-4 top-4 grid size-8 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-ink" (click)="theme.toggle()" [attr.aria-label]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'">
          <i class="pi" [class.pi-sun]="theme.isDark()" [class.pi-moon]="!theme.isDark()" aria-hidden="true"></i>
        </button>
        <div class="w-full max-w-[380px] cp-enter">
          <router-outlet />
        </div>
      </section>
    </div>
  `,
})
export class AuthLayoutComponent {
  protected readonly theme = inject(ThemeService);
  protected readonly points = [
    { icon: 'pi pi-sparkles', title: 'Local AI matching', body: 'Explainable scores from models running on your machine via Ollama.' },
    { icon: 'pi pi-verified', title: 'Ghost-job & scam checks', body: 'Evidence-backed verification before anything is sent.' },
    { icon: 'pi pi-check-square', title: 'You stay in control', body: 'Approval-first automation with limits and an emergency stop.' },
  ];
}
