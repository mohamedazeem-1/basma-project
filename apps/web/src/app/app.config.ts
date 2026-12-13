import { ApplicationConfig, ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth';
import { ReportingErrorHandler } from './core/error-reporter';
import { pageLoadInterceptor } from './shared/page-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideHttpClient(withInterceptors([pageLoadInterceptor, authInterceptor])),
    provideRouter(routes, withComponentInputBinding()),
  ],
};
