import { Injectable, computed, inject, resource } from '@angular/core';
import { Api } from './api';

interface SiteInfo {
  paymentsOpen: boolean;
  passwordReset: boolean;
  contactEmail: string | null;
}

/** What this server offers: payments, password reset by email, and the contact address. */
@Injectable({ providedIn: 'root' })
export class Site {
  private readonly api = inject(Api);
  private readonly info = resource({ loader: () => this.api.get<SiteInfo>('/site') });
  private readonly value = computed(() => (this.info.hasValue() ? this.info.value() : null));

  /** The launch period: payments are not open yet and everything is free. */
  readonly free = computed(() => this.value()?.paymentsOpen === false);
  /** True once we know the server cannot send reset emails. */
  readonly noResetEmail = computed(() => this.value()?.passwordReset === false);
  readonly contactEmail = computed(() => this.value()?.contactEmail ?? null);
}
