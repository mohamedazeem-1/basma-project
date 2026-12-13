import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/**
 * Brings a section in when it is scrolled to: <section reveal>. Children listed in styles.scss
 * (.reveal) follow one after another. Sections already on screen, and people who ask for reduced
 * motion, get the page as it is.
 */
@Directive({ selector: '[reveal]' })
export class Reveal {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (el.getBoundingClientRect().top < innerHeight) return;
      el.classList.add('reveal');
      const seen = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          el.classList.add('in');
          seen.disconnect();
        },
        { rootMargin: '0px 0px -12% 0px' },
      );
      seen.observe(el);
      destroy.onDestroy(() => seen.disconnect());
    });
  }
}
