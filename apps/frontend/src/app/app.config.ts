import { provideHttpClient, withFetch, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { authInterceptor } from './core/auth/auth.interceptor';
import { CareerPilotPreset } from './core/theme/preset';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(
      withFetch(),
      // Angular echoes the readable cp_csrf cookie as X-CSRF-Token on mutating same-origin requests.
      withXsrfConfiguration({ cookieName: 'cp_csrf', headerName: 'X-CSRF-Token' }),
      withInterceptors([authInterceptor]),
    ),
    providePrimeNG({
      ripple: false,
      theme: {
        preset: CareerPilotPreset,
        options: {
          darkModeSelector: '.app-dark',
          cssLayer: { name: 'primeng', order: 'theme, base, primeng, components, utilities' },
        },
      },
    }),
    MessageService,
    ConfirmationService,
    // Restore the session before the first navigation so guards see the real auth state.
    provideAppInitializer(() => inject(AuthService).init()),
  ],
};
