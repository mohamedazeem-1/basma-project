/**
 * Payment gateways. Paymob in production; a fake one for development and tests that signs its
 * callbacks the same way Paymob does, so the callback code is the same for both.
 *
 * Paymob (https://developers.paymob.com):
 * - Checkout: POST {api}/v1/intention/ with the secret key → client_secret; the customer pays on
 *   the unified checkout page {checkout}/?publicKey=…&clientSecret=…
 * - Callbacks: POST JSON {type: 'TRANSACTION' | 'TOKEN', obj}, signed with HMAC-SHA512 (the HMAC
 *   secret) over fixed fields in a fixed order, sent as ?hmac=…
 * - A card saved at checkout comes back as a TOKEN callback. Renewals charge it with a MOTO
 *   integration: an intention for the amount, then POST {api}/api/acceptance/payments/pay.
 */
import { Logger } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export type PayMethod = 'card' | 'wallet' | 'kiosk';

export interface Customer {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export interface CheckoutInput {
  invoiceId: string;
  invoiceNumber: string;
  amountCents: number;
  description: string;
  method: PayMethod;
  customer: Customer;
  /** Where the customer lands after paying. */
  returnUrl: string;
}

export interface ChargeResult {
  orderId: string;
  status: 'paid' | 'pending' | 'failed';
  transactionId?: string;
  error?: string;
}

export type GatewayEvent =
  | { kind: 'transaction'; id: string; orderId: string; success: boolean; pending: boolean; amountCents: number; method: string | null }
  | { kind: 'token'; id: string; orderId: string; token: string; masked: string; brand: string | null };

export interface BillingGateway {
  readonly name: 'paymob' | 'fake' | 'off';
  checkout(input: CheckoutInput): Promise<{ url: string; orderId: string }>;
  chargeSavedCard(input: Omit<CheckoutInput, 'method' | 'returnUrl'> & { token: string }): Promise<ChargeResult>;
  /** Checks the signature; null when it does not match. */
  parseCallback(body: unknown, hmac: string | undefined): GatewayEvent | null;
}

// ── Paymob's callback signature ─────────────────────────────────────────────────────────────

const TRANSACTION_FIELDS = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id',
  'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner',
  'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success',
];
const TOKEN_FIELDS = ['card_subtype', 'created_at', 'email', 'id', 'masked_pan', 'merchant_id', 'order_id', 'token'];

function pick(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** The HMAC Paymob sends with a callback of this type. */
export function paymobHmac(type: 'TRANSACTION' | 'TOKEN', obj: Record<string, unknown>, secret: string): string {
  const fields = type === 'TRANSACTION' ? TRANSACTION_FIELDS : TOKEN_FIELDS;
  const text = fields.map((f) => {
    const v = pick(obj, f);
    return v === undefined || v === null ? '' : String(v);
  }).join('');
  return createHmac('sha512', secret).update(text).digest('hex');
}

function parsePaymobCallback(body: unknown, hmac: string | undefined, secret: string): GatewayEvent | null {
  if (!hmac || !body || typeof body !== 'object') return null;
  const { type, obj } = body as { type?: string; obj?: Record<string, unknown> };
  if ((type !== 'TRANSACTION' && type !== 'TOKEN') || !obj || typeof obj !== 'object') return null;
  const expected = Buffer.from(paymobHmac(type, obj, secret), 'hex');
  const given = Buffer.from(hmac, 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (type === 'TOKEN') {
    return {
      kind: 'token',
      id: String(obj.id),
      orderId: String(obj.order_id),
      token: String(obj.token),
      masked: String(obj.masked_pan ?? ''),
      brand: obj.card_subtype ? String(obj.card_subtype) : null,
    };
  }
  return {
    kind: 'transaction',
    id: String(obj.id),
    orderId: String(pick(obj, 'order.id')),
    success: obj.success === true || obj.success === 'true',
    pending: obj.pending === true || obj.pending === 'true',
    amountCents: Number(obj.amount_cents),
    method: (pick(obj, 'source_data.type') as string | undefined) ?? null,
  };
}

// ── Paymob ──────────────────────────────────────────────────────────────────────────────────

interface PaymobConfig {
  apiUrl: string;
  checkoutUrl: string;
  secretKey: string;
  publicKey: string;
  hmacSecret: string;
  integrations: { card: number; wallet: number | null; kiosk: number | null; moto: number | null };
  callbackUrl: string | null;
}

class PaymobGateway implements BillingGateway {
  readonly name = 'paymob' as const;
  constructor(private readonly cfg: PaymobConfig) {}

  private async intention(input: Omit<CheckoutInput, 'method' | 'returnUrl'>, integration: number, returnUrl?: string) {
    const body = {
      amount: input.amountCents,
      currency: 'EGP',
      payment_methods: [integration],
      items: [{ name: input.description.slice(0, 50), amount: input.amountCents, description: input.invoiceNumber, quantity: 1 }],
      billing_data: {
        first_name: input.customer.firstName || 'NA',
        last_name: input.customer.lastName || 'NA',
        email: input.customer.email,
        phone_number: input.customer.phone || 'NA',
        country: 'EG',
      },
      // Unique per try: Paymob refuses a reused merchant reference.
      special_reference: `${input.invoiceNumber}-${randomUUID().slice(0, 8)}`,
      extras: { invoice_id: input.invoiceId },
      ...(this.cfg.callbackUrl ? { notification_url: this.cfg.callbackUrl } : {}),
      ...(returnUrl ? { redirection_url: returnUrl } : {}),
    };
    const res = await fetch(`${this.cfg.apiUrl}/v1/intention/`, {
      method: 'POST',
      headers: { authorization: `Token ${this.cfg.secretKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { client_secret?: string; intention_order_id?: number | string; payment_keys?: Array<{ key: string }> };
    if (!res.ok || !data.client_secret || !data.intention_order_id) {
      throw new Error(`Paymob intention failed (${res.status}): ${JSON.stringify(data).slice(0, 300)}`);
    }
    return { clientSecret: data.client_secret, orderId: String(data.intention_order_id), paymentKey: data.payment_keys?.[0]?.key ?? null };
  }

  async checkout(input: CheckoutInput) {
    const integration = this.cfg.integrations[input.method];
    if (!integration) throw new Error(`No Paymob integration for ${input.method} (PAYMOB_INTEGRATION_${input.method.toUpperCase()}).`);
    const i = await this.intention(input, integration, input.returnUrl);
    const url = `${this.cfg.checkoutUrl}/?publicKey=${encodeURIComponent(this.cfg.publicKey)}&clientSecret=${encodeURIComponent(i.clientSecret)}`;
    return { url, orderId: i.orderId };
  }

  async chargeSavedCard(input: Omit<CheckoutInput, 'method' | 'returnUrl'> & { token: string }): Promise<ChargeResult> {
    const moto = this.cfg.integrations.moto;
    if (!moto) return { orderId: '', status: 'failed', error: 'PAYMOB_INTEGRATION_MOTO is not set.' };
    const i = await this.intention(input, moto);
    if (!i.paymentKey) return { orderId: i.orderId, status: 'failed', error: 'Paymob returned no payment key.' };
    const res = await fetch(`${this.cfg.apiUrl}/api/acceptance/payments/pay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: { identifier: input.token, subtype: 'TOKEN' }, payment_token: i.paymentKey }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: number; success?: boolean | string; pending?: boolean | string; 'data.message'?: string; data?: { message?: string } };
    const success = data.success === true || data.success === 'true';
    const pending = data.pending === true || data.pending === 'true';
    return {
      orderId: i.orderId,
      transactionId: data.id ? String(data.id) : undefined,
      status: success ? 'paid' : pending ? 'pending' : 'failed',
      error: success || pending ? undefined : (data.data?.message ?? data['data.message'] ?? `Paymob ${res.status}`),
    };
  }

  parseCallback(body: unknown, hmac: string | undefined) {
    return parsePaymobCallback(body, hmac, this.cfg.hmacSecret);
  }
}

// ── Fake (development and tests) ────────────────────────────────────────────────────────────

export const FAKE_HMAC_SECRET = 'basma-fake-paymob-hmac';
let fakeOrder = 1000;

/** Charges made by the fake gateway, for tests. A saved card whose token starts with "fail" is declined. */
export const fakeCharges: Array<{ orderId: string; amountCents: number; token: string; status: ChargeResult['status'] }> = [];

class FakeGateway implements BillingGateway {
  readonly name = 'fake' as const;
  constructor(private readonly apiUrl: string) {}

  async checkout(input: CheckoutInput) {
    const orderId = `fake-${Date.now()}-${++fakeOrder}`;
    const q = new URLSearchParams({ order: orderId, amount: String(input.amountCents), method: input.method, back: input.returnUrl });
    return { url: `${this.apiUrl}/billing/fake-checkout?${q}`, orderId };
  }

  async chargeSavedCard(input: Omit<CheckoutInput, 'method' | 'returnUrl'> & { token: string }): Promise<ChargeResult> {
    const orderId = `fake-${Date.now()}-${++fakeOrder}`;
    const status = input.token.startsWith('fail') ? 'failed' : 'paid';
    fakeCharges.push({ orderId, amountCents: input.amountCents, token: input.token, status });
    return status === 'paid' ? { orderId, status, transactionId: `t-${orderId}` } : { orderId, status, error: 'Card declined (fake gateway).' };
  }

  parseCallback(body: unknown, hmac: string | undefined) {
    return parsePaymobCallback(body, hmac, FAKE_HMAC_SECRET);
  }
}

/** A Paymob-style TRANSACTION callback body and its signature, as the fake checkout sends it. */
export function fakeTransactionCallback(orderId: string, amountCents: number, success: boolean, method = 'card') {
  const obj = {
    id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
    amount_cents: amountCents,
    created_at: new Date().toISOString(),
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    integration_id: 1,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: orderId },
    owner: 1,
    pending: false,
    source_data: { pan: method === 'card' ? '2346' : '01010101010', sub_type: method === 'card' ? 'MasterCard' : method, type: method },
    success,
  };
  return { body: { type: 'TRANSACTION', obj }, hmac: paymobHmac('TRANSACTION', obj, FAKE_HMAC_SECRET) };
}

/** A Paymob-style TOKEN callback (a card saved at checkout). */
export function fakeTokenCallback(orderId: string, token: string, masked = 'xxxx-xxxx-xxxx-2346') {
  const obj = { id: Date.now(), token, masked_pan: masked, merchant_id: 1, card_subtype: 'MasterCard', created_at: new Date().toISOString(), email: 'owner@example.com', order_id: orderId };
  return { body: { type: 'TOKEN', obj }, hmac: paymobHmac('TOKEN', obj, FAKE_HMAC_SECRET) };
}

function int(v: string | undefined): number | null {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
}

/** Payments are not open yet: nothing can be charged, and BillingService gives everyone full access. */
class OffGateway implements BillingGateway {
  readonly name = 'off' as const;
  async checkout(): Promise<never> {
    throw new Error('Payments are not open yet.');
  }
  async chargeSavedCard(): Promise<never> {
    throw new Error('Payments are not open yet.');
  }
  parseCallback(): null {
    return null;
  }
}

/**
 * BILLING_PROVIDER:
 * - `paymob`: real payments.
 * - `off`: payments not open yet; companies use everything free and no trial runs out.
 * - `fake`: a stand-in for development (never in production).
 * When empty: in production, paymob if PAYMOB_SECRET_KEY is set and off if not; fake elsewhere.
 */
export function createBillingGateway(env: NodeJS.ProcessEnv = process.env): BillingGateway {
  const name = env.BILLING_PROVIDER || (env.NODE_ENV === 'production' ? (env.PAYMOB_SECRET_KEY ? 'paymob' : 'off') : 'fake');
  if (name === 'off') return new OffGateway();
  const apiUrl = (env.API_PUBLIC_URL ?? `http://localhost:${env.PORT ?? 3000}`).replace(/\/$/, '') + '/api/v1';
  if (name === 'fake') {
    if (env.NODE_ENV === 'production') throw new Error('BILLING_PROVIDER=fake is not allowed in production.');
    return new FakeGateway(apiUrl);
  }
  if (name !== 'paymob') throw new Error(`Unknown BILLING_PROVIDER ${name}.`);
  const { PAYMOB_SECRET_KEY: secretKey, PAYMOB_PUBLIC_KEY: publicKey, PAYMOB_HMAC_SECRET: hmacSecret } = env;
  const card = int(env.PAYMOB_INTEGRATION_CARD);
  if (!secretKey || !publicKey || !hmacSecret || !card) {
    throw new Error('BILLING_PROVIDER=paymob needs PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_HMAC_SECRET and PAYMOB_INTEGRATION_CARD.');
  }
  if (!env.PAYMOB_INTEGRATION_MOTO) new Logger('Billing').warn('PAYMOB_INTEGRATION_MOTO is not set: saved cards cannot be charged automatically.');
  return new PaymobGateway({
    apiUrl: (env.PAYMOB_API_URL ?? 'https://accept.paymob.com').replace(/\/$/, ''),
    checkoutUrl: (env.PAYMOB_CHECKOUT_URL ?? 'https://eg.checkout.paymob.com').replace(/\/$/, ''),
    secretKey,
    publicKey,
    hmacSecret,
    integrations: { card, wallet: int(env.PAYMOB_INTEGRATION_WALLET), kiosk: int(env.PAYMOB_INTEGRATION_KIOSK), moto: int(env.PAYMOB_INTEGRATION_MOTO) },
    callbackUrl: env.API_PUBLIC_URL ? `${apiUrl}/billing/paymob/callback` : null,
  });
}
