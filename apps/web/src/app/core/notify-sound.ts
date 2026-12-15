import { Injectable, signal } from '@angular/core';

const PREF = 'basma.notifySound';

/**
 * A short two-note chime for a new notification, made with the Web Audio API (no sound file).
 * Browsers only allow sound after the person has clicked or typed on the page, so the audio
 * context is unlocked on the first interaction. Each person can turn it off; the choice is kept
 * on this browser.
 */
@Injectable({ providedIn: 'root' })
export class NotifySound {
  readonly enabled = signal(read());
  private ctx: AudioContext | null = null;

  constructor() {
    if (typeof document === 'undefined') return;
    const unlock = () => {
      this.context()?.resume().catch(() => undefined);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  toggle(): void {
    const next = !this.enabled();
    this.enabled.set(next);
    try {
      localStorage.setItem(PREF, next ? 'on' : 'off');
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
    if (next) this.play();
  }

  /** Plays the chime if sound is on and the browser allows it; otherwise does nothing. */
  play(): void {
    if (!this.enabled()) return;
    const ctx = this.context();
    if (!ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime + 0.01;
    this.note(ctx, 880, start, 0.18);
    this.note(ctx, 1318.5, start + 0.13, 0.32);
  }

  private note(ctx: AudioContext, freq: number, at: number, length: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    return this.ctx;
  }
}

function read(): boolean {
  try {
    return localStorage.getItem(PREF) !== 'off';
  } catch {
    return true;
  }
}
