import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, output, resource, signal, viewChild } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { DatePipe, I18n, TPipe } from '../core/i18n';
import type { AttendanceRecord } from '../core/models';
import { Icon } from '../shared/icon';

type Kind = 'in' | 'out';
type How = { method: 'gps'; lat?: number; lng?: number } | { method: 'qr'; qrToken: string };
interface Consent {
  granted: boolean;
  /** False when the wording changed since the employee answered. */
  current: boolean;
}
interface PunchResult {
  record: AttendanceRecord;
}

const QR_PREFIX = 'basma:attendance:';
/** A check-out this long after yesterday's check-in still closes that shift (as in the API). */
const LONGEST_SHIFT_MS = 16 * 3_600_000;

function cairoDay(at = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(at);
}

/**
 * Checking in and out from the browser, with the same steps as the phone app: consent once, then
 * location and a selfie to check in, location to check out, or the office QR code for either.
 * Remote staff have no office to prove: one tap, and nothing is collected.
 * The camera and location need HTTPS (or localhost).
 */
@Component({
  selector: 'app-punch-card',
  imports: [TPipe, DatePipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="punch">
      <div>
        <span class="soft">{{ now().toISOString() | d: 'long' }}</span>
        <div class="clock">{{ now().toISOString() | d: 'time' }}</div>
        @if (open(); as r) {
          <span class="soft">{{ 'حضورك' | t: 'Checked in' }} {{ r.checkIn | d: 'time' }}</span>
        }
      </div>
      <div class="side">
        @if (records.error() || consent.error()) {
          <span class="soft">{{ 'تعذّر معرفة بصمتك اليوم.' | t: 'We cannot load your day.' }}</span>
          <button type="button" class="btn" (click)="records.reload(); consent.reload()">{{ 'حاول مرة أخرى' | t: 'Try again' }}</button>
        } @else if (finished(); as r) {
          <span class="done"><app-icon name="check" [size]="18" />{{ 'أنهيت يومك' | t: 'Day done' }}: {{ r.checkIn | d: 'time' }} – {{ r.checkOut | d: 'time' }}</span>
        } @else {
          <button type="button" class="btn go" [disabled]="!ready() || busy()" (click)="start()">
            {{ busy() ? i18n.t('لحظة…', 'One moment…') : kind() === 'in' ? i18n.t('سجّل حضورك', 'Check in') : i18n.t('سجّل انصرافك', 'Check out') }}
          </button>
          @if (ready() && !remote()) { <button type="button" class="text" [disabled]="busy()" (click)="show('scan')">{{ 'أو امسح كود المكتب' | t: 'Or scan the office code' }}</button> }
        }
        @if (consent.hasValue() && consent.value().consent && !remote()) {
          <button type="button" class="text small" (click)="show('consent')">{{ 'موافقة الموقع والسيلفي' | t: 'Location and selfie consent' }}</button>
        }
      </div>
      @if (!step() && error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      @if (!step() && notice(); as n) { <div class="alert" [class.success]="n.ok" [class.warning]="!n.ok" role="status">{{ n.text }}</div> }
    </section>

    <dialog #dialog class="card dialog" aria-labelledby="punch-title" (close)="step.set(null)">
      @switch (step()) {
        @case ('consent') {
          <h2 class="h2" id="punch-title">{{ 'موافقتك قبل أول بصمة' | t: 'Your consent before the first check-in' }}</h2>
          <ul>
            <li><b>{{ 'موقعك لحظة البصمة فقط' | t: 'Your location only when you punch' }}</b>{{ 'لا نتابع موقعك طوال اليوم. نرى الموقع مرة واحدة وقت التسجيل.' | t: 'We do not track you during the day. We read your location once, when you punch.' }}</li>
            <li><b>{{ 'سيلفي مع الحضور' | t: 'A selfie with each check-in' }}</b>{{ 'يراها مديرك والموارد البشرية فقط، وتُحذف تلقائيًا بعد 90 يومًا.' | t: 'Only your manager and HR can see it, and it is deleted automatically after 90 days.' }}</li>
            <li><b>{{ 'يمكنك تغيير ردّك' | t: 'You can change your answer' }}</b>{{ 'من هذا المكان نفسه في أي وقت.' | t: 'From this same place, at any time.' }}</li>
          </ul>
          @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
          <button type="button" class="btn primary" [disabled]="busy()" (click)="answer(true)">{{ 'موافق' | t: 'I agree' }}</button>
          <button type="button" class="btn" [disabled]="busy()" (click)="answer(false)">{{ 'لا أوافق، سأسجّل بكود المكتب فقط' | t: 'No, I will use the office code only' }}</button>
        }
        @case ('selfie') {
          <h2 class="h2" id="punch-title">{{ 'سيلفي الحضور' | t: 'Check-in selfie' }}</h2>
          <p class="caption">{{ 'اجعل وجهك داخل الدائرة. يراها مديرك والموارد البشرية فقط، وتُحذف بعد 90 يومًا.' | t: 'Keep your face inside the circle. Only your manager and HR see it; it is deleted after 90 days.' }}</p>
          <div class="view"><video #video data-step="selfie" class="mirror" playsinline></video><span class="face" aria-hidden="true"></span></div>
          @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
          <button type="button" class="btn primary" [disabled]="!cameraOn() || busy()" (click)="capture()">
            <app-icon name="camera" [size]="18" />{{ busy() ? i18n.t('جارٍ التسجيل…', 'Checking in…') : i18n.t('صوّر وسجّل حضورك', 'Take photo and check in') }}
          </button>
          <button type="button" class="btn" [disabled]="busy()" (click)="show('scan')">{{ 'امسح كود المكتب بدلًا من ذلك' | t: 'Scan the office code instead' }}</button>
        }
        @case ('scan') {
          <h2 class="h2" id="punch-title">{{ kind() === 'in' ? i18n.t('الحضور بكود المكتب', 'Check in with the office code') : i18n.t('الانصراف بكود المكتب', 'Check out with the office code') }}</h2>
          <p class="caption">{{ 'وجّه الكاميرا إلى الكود الظاهر على شاشة المكتب. لا نحفظ أي صورة.' | t: 'Point the camera at the code on the office screen. No picture is saved.' }}</p>
          <div class="view"><video #video data-step="scan" playsinline></video></div>
          @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
        }
      }
      <button type="button" class="btn ghost" [disabled]="busy()" (click)="hide()">{{ 'إلغاء' | t: 'Cancel' }}</button>
    </dialog>
  `,
  styles: `
    :host { display: block; }
    .punch { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px 24px; padding: 20px 24px; border-radius: var(--radius-lg); background: var(--brand-block); color: #fff; }
    .soft { font-size: 14px; color: #c9d3e3; }
    .clock { font-size: 34px; line-height: 44px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .side { display: flex; flex-direction: column; align-items: stretch; gap: 6px; min-width: min(260px, 100%); }
    .go { height: 52px; border: 0; background: #2dd4bf; color: #1b2a4a; font-size: 17px; }
    .text { padding: 6px; border: 0; background: none; color: #5eead4; font: inherit; font-size: 14px; font-weight: 600; text-decoration: underline; cursor: pointer; }
    .text:disabled { opacity: 0.5; cursor: default; }
    .small { font-size: 12px; font-weight: 400; color: #c9d3e3; }
    .punch :focus-visible { outline-color: #5eead4; }
    .done { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; color: #5eead4; }
    .punch .alert { flex-basis: 100%; color: #1b2a4a; background: #ccfbf1; }
    .punch .alert.warning { background: #fef3c7; }
    .punch .alert.danger { background: #fee2e2; }
    .dialog { width: min(440px, calc(100vw - 24px)); padding: 20px; border: 1px solid var(--line); box-shadow: var(--shadow-pop); color: var(--ink); }
    .dialog::backdrop { background: rgba(14, 22, 38, 0.6); }
    .dialog p { margin: 0; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
    li { font-size: 14px; line-height: 1.7; color: var(--ink-muted); }
    li b { display: block; color: var(--ink); font-size: 15px; }
    .view { position: relative; overflow: hidden; border-radius: 14px; background: #0e1626; aspect-ratio: 1; max-height: 52vh; }
    video { width: 100%; height: 100%; object-fit: cover; }
    .mirror { transform: scaleX(-1); }
    .face { position: absolute; inset: 10% 22%; border: 3px dashed #2dd4bf; border-radius: 50%; }
    @media (max-width: 560px) { .side { flex: 1 1 100%; } }
  `,
})
export class PunchCard {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  protected readonly i18n = inject(I18n);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  /** After every recorded punch, so the page can refresh its numbers. */
  readonly punched = output<void>();

  protected readonly now = signal(new Date());
  protected readonly step = signal<'consent' | 'selfie' | 'scan' | null>(null);
  protected readonly busy = signal(false);
  protected readonly cameraOn = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<{ ok: boolean; text: string } | null>(null);

  /** Yesterday too: a night shift is checked out after midnight. */
  protected readonly records = resource({
    params: () => this.auth.user()?.employeeId ?? undefined,
    loader: ({ params: employeeId }) => this.api.get<AttendanceRecord[]>('/attendance', { employeeId, from: cairoDay(new Date(Date.now() - 86_400_000)), to: cairoDay() }),
  });
  protected readonly consent = resource({ loader: () => this.api.get<{ consent: Consent | null; remote: boolean }>('/attendance/consent') });
  protected readonly remote = computed(() => this.consent.hasValue() && this.consent.value().remote);
  protected readonly ready = computed(() => this.records.hasValue() && this.consent.hasValue());

  private readonly today = computed(() => (this.records.hasValue() ? this.records.value() : []).find((r) => r.workDate === cairoDay(this.now())) ?? null);
  /** The shift to check out of, if any. */
  protected readonly open = computed(() => {
    const today = this.today();
    if (today?.checkIn) return today.checkOut ? null : today;
    const last = (this.records.hasValue() ? this.records.value() : []).find((r) => r.workDate !== cairoDay(this.now()) && r.checkIn && !r.checkOut);
    return last && this.now().getTime() - Date.parse(last.checkIn!) < LONGEST_SHIFT_MS ? last : null;
  });
  protected readonly finished = computed(() => {
    const t = this.today();
    return t?.checkIn && t.checkOut ? t : null;
  });
  protected readonly kind = computed<Kind>(() => (this.open() ? 'out' : 'in'));

  /** Kept until a punch is answered, so trying again after a lost connection never counts it twice. */
  private ref: string | null = null;

  constructor() {
    const timer = setInterval(() => this.now.set(new Date()), 15_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    // The camera runs only while its own step is showing: leaving the step stops it at once,
    // without waiting for the <video> to leave the page.
    effect((onCleanup) => {
      const video = this.video()?.nativeElement;
      const step = this.step();
      if (!video || video.dataset['step'] !== step) return;
      const scanning = step === 'scan';
      const stop = new AbortController();
      onCleanup(() => stop.abort());
      void this.camera(video, scanning, stop.signal);
    });
  }

  protected start(): void {
    this.notice.set(null);
    const consent = this.consent.value()?.consent;
    if (this.remote()) void this.run(async () => void (await this.send({ method: 'gps' })));
    else if (!consent?.current) this.show('consent');
    else if (!consent.granted) this.show('scan');
    else if (this.kind() === 'in') this.show('selfie');
    else void this.run(async () => void (await this.send(await this.position())));
  }

  protected show(step: 'consent' | 'selfie' | 'scan'): void {
    this.error.set(null);
    this.notice.set(null);
    this.step.set(step);
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected hide(): void {
    this.step.set(null);
    this.error.set(null);
    this.dialog().nativeElement.close();
  }

  protected answer(granted: boolean): Promise<void> {
    return this.run(async () => {
      const first = !this.consent.value()?.consent?.current;
      this.consent.set({ ...(await this.api.post<{ consent: Consent }>('/attendance/consent', { granted })), remote: false });
      // The first answer came from tapping "check in": carry on with it.
      if (!first || this.finished()) this.hide();
      else if (!granted) this.show('scan');
      else if (this.kind() === 'in') this.show('selfie');
      else await this.send(await this.position());
    });
  }

  protected capture(): Promise<void> {
    return this.run(async () => {
      // Location and photo together, so the selfie belongs to this punch.
      const photo = await snapshot(this.video()!.nativeElement);
      const ref = await this.send(await this.position());
      const form = new FormData();
      form.append('clientRef', ref);
      form.append('photo', photo, 'selfie.jpg');
      // The check-in counts even if the photo fails; HR sees it without one.
      await this.api.post('/attendance/selfie', form).catch(() => {
        const n = this.notice();
        this.notice.set({ ok: false, text: `${n?.text ?? ''} ${this.i18n.t('لم تُرفع الصورة، ولا تحتاج إلى فعل شيء.', 'The photo did not upload; nothing else to do.')}` });
      });
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await work();
    } catch (err) {
      this.error.set(this.text(err));
    } finally {
      this.busy.set(false);
    }
  }

  private async send(how: How): Promise<string> {
    const kind = this.kind();
    this.ref ??= crypto.randomUUID();
    const ref = this.ref;
    let result: PunchResult;
    try {
      result = await this.api.post<PunchResult>(`/attendance/check-${kind}`, { ...how, clientRef: ref });
    } catch (err) {
      // An answer from the server means the punch was refused, not lost.
      if (err instanceof HttpErrorResponse && err.status > 0 && err.status < 500) this.ref = null;
      throw err;
    }
    this.ref = null;
    // The record only says where the day's check-in was made.
    const outside = kind === 'in' && result.record.withinGeofence === false;
    this.hide();
    this.notice.set({
      ok: !outside,
      text: outside
        ? this.i18n.t('تم تسجيل حضورك، لكنك خارج مكان المكتب. سيرى مديرك ذلك.', 'Checked in, but you are outside the office. Your manager will see this.')
        : kind === 'in'
          ? this.i18n.t('تم تسجيل حضورك. يومك سعيد!', 'Checked in. Have a good day!')
          : this.i18n.t('تم تسجيل انصرافك. شكرًا لمجهودك!', 'Checked out. See you tomorrow!'),
    });
    this.now.set(new Date());
    this.records.reload();
    this.punched.emit();
    return ref;
  }

  private position(): Promise<How> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('no-location'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ method: 'gps', lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
        (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'location-denied' : 'no-location')),
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
      );
    });
  }

  private async camera(video: HTMLVideoElement, scanning: boolean, signal: AbortSignal): Promise<void> {
    this.cameraOn.set(false);
    let stream: MediaStream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: scanning ? 'environment' : 'user', width: { ideal: 1280 } }, audio: false });
    } catch (err) {
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      if (!signal.aborted) this.error.set(this.text(new Error(denied ? 'camera-denied' : 'no-camera')));
      return;
    }
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    video.muted = true;
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    if (signal.aborted) return;
    this.cameraOn.set(true);
    if (scanning) await this.scan(video, signal);
  }

  /** Looks for the office code until one is accepted or the dialog closes. */
  private async scan(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
    const { default: jsQR } = await import('jsqr');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let refused = '';
    while (!signal.aborted) {
      await new Promise((r) => setTimeout(r, 200));
      if (signal.aborted || this.busy() || !video.videoWidth) continue;
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data;
      // A refused code is not sent again; the screen shows a new one within 30 seconds.
      if (!code || code === refused) continue;
      const token = code.startsWith(QR_PREFIX) ? code.slice(QR_PREFIX.length) : '';
      if (!/^\d+\.[\w-]{10,60}$/.test(token)) {
        this.error.set(this.i18n.t('هذا ليس كود الحضور الخاص ببصمة.', 'This is not a Basma attendance code.'));
        continue;
      }
      await this.run(async () => {
        await this.send({ method: 'qr', qrToken: token }).catch((err) => {
          if (err instanceof HttpErrorResponse && err.status === 422) refused = code;
          throw err;
        });
      });
      // After a lost connection, wait a little before the same code is tried again.
      if (this.error()) await new Promise((r) => setTimeout(r, 1500));
    }
  }

  /** A message for the person, in their language. The API's own messages are in English. */
  private text(err: unknown): string {
    const t = (ar: string, en: string) => this.i18n.t(ar, en);
    const message = errorMessage(err);
    if (err instanceof HttpErrorResponse && (err.status === 0 || err.status >= 500)) {
      return t('لا يوجد اتصال بالخادم، ولم تُؤكَّد البصمة بعد. حاول مرة أخرى.', 'Cannot reach the server, so the punch is not confirmed. Try again.');
    }
    switch (message) {
      case 'location-denied':
        return t('المتصفح يمنع الوصول إلى الموقع. اسمح لبصمة بالوصول إلى الموقع من إعدادات المتصفح، أو امسح كود المكتب.', 'Location is blocked. Allow it for Basma in your browser settings, or scan the office code.');
      case 'no-location':
        return t('تعذّر تحديد موقعك. شغّل الـ GPS وحاول مرة أخرى، أو امسح كود المكتب.', 'We cannot find your location. Turn on GPS and try again, or scan the office code.');
      case 'camera-denied':
        return t('المتصفح يمنع الكاميرا. اسمح لبصمة باستخدام الكاميرا من إعدادات المتصفح وحاول مرة أخرى.', 'The camera is blocked. Allow it for Basma in your browser settings and try again.');
      case 'no-camera':
        return t('لا توجد كاميرا تعمل على هذا الجهاز. سجّل حضورك من موبايلك.', 'No working camera on this device. Use your phone.');
      case 'You are outside the office area.':
        return t('أنت خارج مكان المكتب، لذلك لم تُسجَّل البصمة.', 'You are outside the office, so the punch was not recorded.');
      case 'The QR code is not valid or has expired. Scan it again.':
        return t('انتهت صلاحية الكود. امسح الكود الجديد الظاهر على الشاشة.', 'The code has expired. Scan the new one on the screen.');
      case 'Your account is not linked to an employee record.':
        return t('حسابك غير مرتبط بملف موظف. تواصل مع الموارد البشرية.', 'Your account is not linked to an employee record. Ask HR.');
      default:
        return message;
    }
  }
}

/** A JPEG small enough for a weak connection, clear enough to recognise a face. */
function snapshot(video: HTMLVideoElement): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(640, video.videoWidth);
  canvas.height = Math.round((video.videoHeight * canvas.width) / video.videoWidth);
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no-camera'))), 'image/jpeg', 0.7));
}
