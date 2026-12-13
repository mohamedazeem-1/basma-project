import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TPipe } from '../core/i18n';

/** Who owns Basma. The one place to change the name or the wording. */
@Component({
  selector: 'app-copyright',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `© {{ year }} {{ 'محمد عبد العظيم. جميع الحقوق محفوظة.' | t: 'Mohamed Abdelaziem. All rights reserved.' }}`,
})
export class Copyright {
  protected readonly year = new Date().getFullYear();
}
