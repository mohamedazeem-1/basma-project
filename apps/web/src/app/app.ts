import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { I18n } from './core/i18n';
import { Seo } from './core/seo';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<router-outlet />',
})
export class App {
  // Created here so <html dir/lang> is set before the first screen renders.
  protected readonly i18n = inject(I18n);
  // Page titles, descriptions and the canonical link for search engines and the browser tab.
  protected readonly seo = inject(Seo);
}
