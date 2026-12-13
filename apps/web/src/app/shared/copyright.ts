import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Who owns Basma, the same line in both languages. The one place to change it. */
@Component({
  selector: 'app-copyright',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<bdi dir="ltr" lang="en">Copyright © {{ year }} Mohamed Abdelaziem</bdi>`,
})
export class Copyright {
  protected readonly year = new Date().getFullYear();
}
