import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/**
 * Counts a number up from 0 when it first shows (or from the old value when it changes):
 * <span [countUp]="present()"></span>. Non-numbers are shown as they are. Respects
 * prefers-reduced-motion.
 */
@Directive({ selector: '[countUp]' })
export class CountUp {
  readonly countUp = input<number | string | null | undefined>();
  /** Decimal places to show while counting and at the end. */
  readonly decimals = input(0);

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private shown = 0;
  private frame = 0;

  constructor() {
    effect((onCleanup) => {
      const target = this.countUp();
      const decimals = this.decimals();
      cancelAnimationFrame(this.frame);
      if (typeof target !== 'number' || !Number.isFinite(target)) {
        this.el.textContent = target == null ? '—' : String(target);
        return;
      }
      const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const from = this.shown;
      if (reduce || from === target) {
        this.shown = target;
        this.el.textContent = fmt(target);
        return;
      }
      const start = performance.now();
      const ms = 700;
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / ms);
        const eased = 1 - Math.pow(1 - p, 3);
        this.shown = from + (target - from) * eased;
        this.el.textContent = fmt(p === 1 ? target : this.shown);
        if (p < 1) this.frame = requestAnimationFrame(step);
        else this.shown = target;
      };
      this.frame = requestAnimationFrame(step);
      onCleanup(() => cancelAnimationFrame(this.frame));
    });
  }
}
