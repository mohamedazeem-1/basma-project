import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Auth } from '../core/auth';
import { TPipe } from '../core/i18n';

/** Placeholder until the dashboard screen (02-web-hr/01-dashboard) is built. */
@Component({
  selector: 'app-dashboard',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="page"><header class="page-header"><div class="titles">
    <h1 class="h1">{{ 'أهلاً' | t: 'Welcome' }} {{ auth.user()?.fullName }}</h1>
    <span class="caption">{{ auth.company()?.name }}</span></div></header></div>`,
})
export class Dashboard {
  protected readonly auth = inject(Auth);
}
