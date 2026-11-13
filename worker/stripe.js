// Card payments through Stripe Checkout (step 6).
//
// Paying for an event and buying the yearly pass both send the customer to a
// Stripe-hosted payment page. Nothing goes live from the browser coming back:
// only Stripe's signed notification (the webhook) puts an event live or
// starts a pass, so a payment can't be faked by visiting a "success" link.
//
// Secrets: STRIPE_SECRET_KEY (sk_test_... or sk_live_...) and
// STRIPE_WEBHOOK_SECRET (whsec_..., from the webhook endpoint in Stripe).

import { PASS, makeLive, tierFor } from './pricing.js'

const API = 'https://api.stripe.com/v1'
const SIGNATURE_TOLERANCE_SECONDS = 300

export const paymentsOn = (env) => Boolean(env.STRIPE_SECRET_KEY)

// Stripe wants form encoding with nested keys: line_items[0][price_data][currency]=gbp
export function formEncode(params, prefix = '', out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    const name = prefix ? `${prefix}[${key}]` : key
    if (typeof value === 'object') formEncode(value, name, out)
    else out.append(name, String(value))
  }
  return out
}

async function stripe(env, method, path, params, idempotencyKey = '') {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      // Lets a retried request (e.g. two taps on Pay) reuse the first result.
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: params ? formEncode(params).toString() : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    console.log(`[stripe] ${method} ${path} failed (${response.status}): ${data?.error?.message || ''}`)
    throw new Error('The payment page couldn’t be opened. Please try again in a moment.')
  }
  return data
}

// One Stripe customer per account, so receipts and the pass sit together.
async function stripeCustomer(env, account) {
  const row = await env.DB.prepare(`SELECT stripe_customer_id FROM accounts WHERE id = ? LIMIT 1`).bind(account.id).first()
  if (row?.stripe_customer_id) return row.stripe_customer_id
  const customer = await stripe(env, 'POST', '/customers', {
    email: account.email,
    ...(account.name ? { name: account.name } : {}),
    metadata: { account_id: account.id },
  }, `customer-${account.id}`)
  await env.DB.prepare(`UPDATE accounts SET stripe_customer_id = ? WHERE id = ?`).bind(customer.id, account.id).run()
  return customer.id
}

// Stripe Tax. Off until STRIPE_TAX is "on" in wrangler.jsonc, which is for
// once you're VAT registered and have added the registration in Stripe.
// Prices stay as shown (VAT included), so customers never pay more than
// the price on the page.
// txcd_10000000: electronically supplied services.
const TAX_CODE = 'txcd_10000000'
const taxOn = (env) => env.STRIPE_TAX === 'on'
function taxParams(env) {
  if (!taxOn(env)) return {}
  return {
    automatic_tax: { enabled: true },
    billing_address_collection: 'required',
    customer_update: { address: 'auto', name: 'auto' },
    tax_id_collection: { enabled: true },
  }
}
const priceTax = (env) => (taxOn(env) ? { tax_behavior: 'inclusive' } : {})
const productTax = (env) => (taxOn(env) ? { tax_code: TAX_CODE } : {})

const appOrigin = (env) => `https://app.${env.APP_DOMAIN}`

export async function eventCheckout(env, account, event, quote) {
  const customer = await stripeCustomer(env, account)
  const label = quote.payPence < quote.fullPence
    ? `Up to ${quote.guests} guests (difference with your yearly pass)`
    : `Up to ${quote.guests} guests`
  const session = await stripe(env, 'POST', '/checkout/sessions', {
    mode: 'payment',
    customer,
    client_reference_id: account.id,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'gbp',
        unit_amount: quote.payPence,
        ...priceTax(env),
        product_data: { name: `${event.title}: disposable camera`, description: `${label}. ${event.slug}.${env.APP_DOMAIN}`, ...productTax(env) },
      },
    }],
    metadata: { kind: 'event', account_id: account.id, event_id: String(event.id), tier_guests: String(quote.guests) },
    payment_intent_data: { description: `${event.title} (${event.slug})` },
    ...taxParams(env),
    success_url: `${appOrigin(env)}/events/${event.slug}?paid=1`,
    cancel_url: `${appOrigin(env)}/events/${event.slug}`,
  })
  return session.url
}

export async function passCheckout(env, account, returnPath = '/') {
  const customer = await stripeCustomer(env, account)
  const back = returnPath.startsWith('/') && !returnPath.startsWith('//') ? returnPath : '/'
  const join = back.includes('?') ? '&' : '?'
  const session = await stripe(env, 'POST', '/checkout/sessions', {
    mode: 'subscription',
    customer,
    client_reference_id: account.id,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'gbp',
        unit_amount: PASS.pence,
        recurring: { interval: 'year' },
        ...priceTax(env),
        product_data: { name: 'Yearly pass', description: `Unlimited events up to ${PASS.maxGuests} guests each`, ...productTax(env) },
      },
    }],
    metadata: { kind: 'pass', account_id: account.id },
    subscription_data: { metadata: { kind: 'pass', account_id: account.id } },
    ...taxParams(env),
    success_url: `${appOrigin(env)}${back}${join}pass=1`,
    cancel_url: `${appOrigin(env)}${back}`,
  })
  return session.url
}

// Stripe's own page for updating the card, getting invoices or cancelling.
export async function billingPortal(env, account) {
  const row = await env.DB.prepare(`SELECT stripe_customer_id FROM accounts WHERE id = ? LIMIT 1`).bind(account.id).first()
  if (!row?.stripe_customer_id) throw new Error('There’s nothing to manage yet.')
  const session = await stripe(env, 'POST', '/billing_portal/sessions', { customer: row.stripe_customer_id, return_url: `${appOrigin(env)}/` })
  return session.url
}

// ---------- webhook ----------

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function verifySignature(payload, header, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false
  const parts = header.split(',').map((p) => p.trim().split('='))
  const t = Number(parts.find(([k]) => k === 't')?.[1])
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v)
  if (!Number.isFinite(t) || !signatures.length) return false
  if (Math.abs(nowSeconds - t) > SIGNATURE_TOLERANCE_SECONDS) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)))
  return signatures.some((s) => safeEqual(s, expected))
}

// Records a payment once. Returns false if Stripe already told us about it.
async function recordPayment(env, stripeId, fields) {
  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO payments (id, stripe_id, account_id, event_id, kind, amount_pence, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(crypto.randomUUID(), stripeId, fields.accountId || null, fields.eventId || null, fields.kind, fields.amount || 0, new Date().toISOString()).run()
  return Boolean(result?.meta?.changes)
}

// The end of the paid year. Newer Stripe API versions keep it on the item.
function periodEnd(subscription) {
  const end = subscription?.current_period_end || subscription?.items?.data?.[0]?.current_period_end
  return end ? new Date(end * 1000).toISOString() : null
}

async function updatePass(env, subscription) {
  const account = await env.DB.prepare(`SELECT id, pass_until FROM accounts WHERE stripe_customer_id = ? LIMIT 1`).bind(subscription.customer).first()
  if (!account) return
  const live = ['active', 'trialing', 'past_due'].includes(subscription.status)
  const end = periodEnd(subscription)
  if (live && end) {
    await env.DB.prepare(`UPDATE accounts SET pass_until = ?, pass_renews = ?, stripe_subscription_id = ? WHERE id = ?`)
      .bind(end, subscription.cancel_at_period_end ? 0 : 1, subscription.id, account.id).run()
  } else if (['canceled', 'unpaid', 'incomplete_expired'].includes(subscription.status)) {
    // Ended (at the end of the year, or cancelled straight away): stop now.
    const now = new Date().toISOString()
    await env.DB.prepare(`UPDATE accounts SET pass_until = CASE WHEN pass_until > ? THEN ? ELSE pass_until END, pass_renews = 0 WHERE id = ?`)
      .bind(now, now, account.id).run()
  }
}

const money = (pence) => `£${(pence / 100).toFixed(2)}`

async function sendEmail(env, to, subject, text) {
  if (!env.RESEND_API_KEY || !to) return
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.NOTIFY_FROM || 'Online Disposable Camera <hello@onlinedisposablecamera.co.uk>', to: [to], subject, text }),
  })
  if (!response.ok) console.log(`[stripe] email failed (${response.status})`)
}

async function eventHost(env, eventId, slug) {
  const row = await env.DB.prepare(`SELECT hostname FROM event_domains WHERE event_id = ? ORDER BY is_primary DESC LIMIT 1`).bind(eventId).first()
  return row?.hostname || `${slug}.${env.APP_DOMAIN}`
}

async function eventPaid(env, session) {
  const eventId = Number(session.metadata?.event_id)
  const tier = tierFor(session.metadata?.tier_guests)
  if (!eventId || session.payment_status !== 'paid') return
  // Going live is safe to repeat; the payment record makes sure the emails
  // only go once, even if Stripe sends this notification again.
  const wentLive = await makeLive(env, eventId, 'card', tier?.guests || null)
  if (!(await recordPayment(env, session.id, { kind: 'event', accountId: session.metadata.account_id, eventId, amount: session.amount_total }))) return
  const event = await env.DB.prepare(`SELECT id, slug, title, gallery_unlock_at FROM events WHERE id = ? LIMIT 1`).bind(eventId).first()
  const account = await env.DB.prepare(`SELECT email FROM accounts WHERE id = ? LIMIT 1`).bind(session.metadata.account_id).first()
  if (!event) return
  const host = await eventHost(env, event.id, event.slug)
  if (account?.email) {
    await sendEmail(env, account.email, `${event.title} is live`, [
      'Hi,',
      '',
      `Thanks for your payment. Your disposable camera for ${event.title} is live:`,
      `https://${host}`,
      '',
      'Share that link, or put its QR code on your tables, and guests can start taking photos straight away.',
      '',
      `Your dashboard: https://${host}/admin`,
      `Your events: https://app.${env.APP_DOMAIN}`,
      '',
      'Any questions, just reply to this email.',
      '',
      'Jonny',
      'Online Disposable Camera',
    ].join('\n'))
  }
  await sendEmail(env, env.NOTIFY_EMAIL, `New booking: ${event.title} (${money(session.amount_total || 0)})`,
    `${account?.email || 'A customer'} paid ${money(session.amount_total || 0)} for ${event.title}, up to ${tier?.guests || '?'} guests.\nhttps://${host}\n${wentLive ? 'It is now live.' : 'It was already live, so nothing changed.'}`)
}

async function passStarted(env, session) {
  if (session.customer && session.metadata?.account_id) {
    await env.DB.prepare(`UPDATE accounts SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?`)
      .bind(session.customer, session.metadata.account_id).run()
  }
  if (session.subscription) await updatePass(env, await stripe(env, 'GET', `/subscriptions/${session.subscription}`))
  if (!(await recordPayment(env, session.id, { kind: 'pass', accountId: session.metadata?.account_id, amount: session.amount_total }))) return
  const account = await env.DB.prepare(`SELECT email FROM accounts WHERE id = ? LIMIT 1`).bind(session.metadata?.account_id).first()
  await sendEmail(env, env.NOTIFY_EMAIL, `New yearly pass (${money(session.amount_total || 0)})`, `${account?.email || 'A customer'} bought the yearly pass.`)
}

export async function handleStripeWebhook(request, env) {
  const payload = await request.text()
  if (!(await verifySignature(payload, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET))) {
    return new Response('Bad signature', { status: 400 })
  }
  let event
  try { event = JSON.parse(payload) } catch { return new Response('Bad payload', { status: 400 }) }
  const object = event.data?.object || {}

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      if (object.metadata?.kind === 'event') await eventPaid(env, object)
      if (object.metadata?.kind === 'pass') await passStarted(env, object)
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted' || event.type === 'customer.subscription.created') {
      if (object.metadata?.kind === 'pass' || !object.metadata?.kind) await updatePass(env, object)
    } else if (event.type === 'invoice.paid') {
      // Each year's renewal moves the pass on another year.
      const subscriptionId = object.subscription || object.parent?.subscription_details?.subscription
      if (subscriptionId) await updatePass(env, await stripe(env, 'GET', `/subscriptions/${subscriptionId}`))
    }
  } catch (error) {
    // A 500 makes Stripe try again later.
    console.log(`[stripe] webhook ${event.type} failed: ${error?.message}`)
    return new Response('Try again', { status: 500 })
  }
  return new Response('ok')
}
