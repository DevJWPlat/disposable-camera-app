// Card payments through Stripe Checkout (step 6).
//
// Paying for an event and buying the yearly pass both send the customer to a
// Stripe-hosted payment page. Nothing goes live from the browser coming back:
// only Stripe's signed notification (the webhook) puts an event live or
// starts a pass, so a payment can't be faked by visiting a "success" link.
//
// Secrets: STRIPE_SECRET_KEY (sk_test_... or sk_live_...) and
// STRIPE_WEBHOOK_SECRET (whsec_..., from the webhook endpoint in Stripe).

import { PASS, TIERS, makeLive, tierFor, passState, accountQuote, staffDiscountSQL } from './pricing.js'

const API = 'https://api.stripe.com/v1'
const SIGNATURE_TOLERANCE_SECONDS = 300

function stripeMode(env) {
  if (env.STRIPE_MODE === 'live') return 'live'
  if (env.STRIPE_MODE === 'test') return 'test'
  return null
}

export const paymentsOn = (env) => {
  const mode = stripeMode(env)
  const key = env.STRIPE_SECRET_KEY || ''

  return Boolean(
    mode &&
    (
      key.startsWith(`sk_${mode}_`) ||
      key.startsWith(`rk_${mode}_`)
    )
  )
}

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
  if (!paymentsOn(env)) {
    throw new Error('Payments are not configured for this environment.')
  }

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

const appOrigin = (env) =>
  env.ALLOW_DEV_ACCOUNT === 'true' &&
  env.CHECKOUT_RETURN_ORIGIN === 'http://127.0.0.1:8790'
    ? env.CHECKOUT_RETURN_ORIGIN
    : `https://app.${env.APP_DOMAIN}`

async function protectedCheckout(env, scope, accountId, eventId, params) {
  const attemptId = crypto.randomUUID()
  const periodKey = params.metadata?.pass_period_key || null
  const amount = Number(params.line_items?.[0]?.price_data?.unit_amount || 0)
  const tier = Number(params.metadata?.tier_guests || 0)
  const tierPrices = TIERS.map(t => `WHEN ${t.guests} THEN ${t.pence}`).join(' ')
  const covered = tierFor(PASS.maxGuests).pence
  const discounted = `a.active=1 AND a.period_key IS NOT NULL AND a.used<a.event_limit`
  const fullPrice = `CASE e.tier_guests ${tierPrices} END`
  const staffPercent = staffDiscountSQL(env, 'e.tier_guests', 'a.id')
  const expectedAmount = `CASE WHEN ${discounted} THEN MAX(0, (${fullPrice})-${covered}) ELSE CAST(((${fullPrice})*(100-${staffPercent})+50)/100 AS INTEGER) END`
  const valid = `a.id=? AND a.founder_access=0 AND CASE WHEN ? IS NULL THEN a.active=0
    ELSE EXISTS (SELECT 1 FROM events e JOIN event_members m ON m.event_id=e.id
      WHERE e.id=? AND e.status='draft' AND e.is_active=1 AND e.purged_at IS NULL
        AND m.account_id=a.id AND m.role='owner' AND e.tier_guests=?
        AND NOT (a.active=1 AND a.period_key IS NULL)
        AND ?=(${expectedAmount})
        AND ? IS CASE WHEN ${discounted} THEN a.period_key ELSE NULL END)
    END`
  const bind = [accountId,eventId,eventId,tier,amount,periodKey]
  if (!(await env.DB.prepare(`SELECT 1 FROM odc_pass_state a WHERE ${valid}`).bind(...bind).first())) {
    throw new Error('Your event or pass has changed. Refresh the page before checking out.')
  }
  // Do not insert when another draft holds the last allowance slot.
  // An existing reservation is still eligible for safe reuse below.
  await env.DB.prepare(`INSERT OR IGNORE INTO checkout_sessions
    (scope,attempt_id,account_id,event_id,params_json,created_at,pass_period_key)
    SELECT ?,?,?,?,?,?,? FROM odc_pass_state a WHERE ${valid}
      AND (? IS NULL OR a.used+a.reserved<a.event_limit)
      AND NOT EXISTS (SELECT 1 FROM checkout_sessions WHERE scope=?)`)
    .bind(scope,attemptId,accountId,eventId,JSON.stringify(params),new Date().toISOString(),periodKey,
      ...bind,periodKey,scope).run()

  const row = await env.DB.prepare(
    `SELECT * FROM checkout_sessions WHERE scope = ? LIMIT 1`,
  ).bind(scope).first()

  if (!row || row.account_id !== accountId) {
    throw new Error('Checkout is unavailable. Another checkout may be holding your final pass allowance. Cancel it or refresh and try again.')
  }
  const previous = JSON.parse(row.params_json)
  const samePackage = previous.mode === params.mode &&
    previous.metadata?.tier_guests === params.metadata?.tier_guests &&
    (previous.metadata?.pass_period_key || null) === periodKey &&
    previous.line_items?.[0]?.price_data?.unit_amount === amount

  if (row.stripe_session_id) {
    const existing = await stripe(
      env, 'GET', `/checkout/sessions/${row.stripe_session_id}`,
    )

    if (existing.status === 'open' && existing.url) {
      if (samePackage) {
        return existing
      }

      // The package has changed. Expire the old checkout
      // before allowing a replacement to be created.
      const expired = await stripe(
        env,
        'POST',
        `/checkout/sessions/${row.stripe_session_id}/expire`,
        {},
        `expire-${row.attempt_id}`,
      )

      if (expired.status !== 'expired') {
        throw new Error(
          'Your previous checkout could not be closed. Please try again.'
        )
      }

      await env.DB.prepare(
        `DELETE FROM checkout_sessions
         WHERE scope = ? AND attempt_id = ?`,
      ).bind(scope, row.attempt_id).run()

      return protectedCheckout(
        env, scope, accountId, eventId, params
      )
    }

    if (existing.status === 'expired') {
      await env.DB.prepare(
        `DELETE FROM checkout_sessions
         WHERE scope = ? AND attempt_id = ?`,
      ).bind(scope, row.attempt_id).run()

      return protectedCheckout(env, scope, accountId, eventId, params)
    }

    if (
      scope.startsWith('pass:') &&
      existing.status === 'complete' &&
      existing.subscription
    ) {
      const subscription = await stripe(
        env, 'GET', `/subscriptions/${existing.subscription}`
      )

      const current = await env.DB.prepare(
        `SELECT pass_until FROM accounts WHERE id = ?`
      ).bind(accountId).first()

      const activePass = Boolean(
        current?.pass_until &&
        current.pass_until > new Date().toISOString()
      )

      if (
        current &&
        !activePass &&
        ['canceled', 'incomplete_expired'].includes(subscription.status)
      ) {
        await env.DB.prepare(
          `DELETE FROM checkout_sessions
           WHERE scope = ? AND attempt_id = ?`
        ).bind(scope, row.attempt_id).run()

        return protectedCheckout(
          env, scope, accountId, eventId, params
        )
      }
    }

    throw new Error(
      'A checkout has already been completed or is processing. Please do not pay again.',
    )
  }

  // Do not reuse an unresolved idempotency key indefinitely.
  if (Date.now() - Date.parse(row.created_at) > 23 * 3600000) {
    throw new Error(
      'An earlier checkout needs checking. Please contact us before paying again.',
    )
  }

  const session = await stripe(
    env,
    'POST',
    '/checkout/sessions',
    JSON.parse(row.params_json),
    `checkout-${row.attempt_id}`,
  )

  await env.DB.prepare(
    `UPDATE checkout_sessions SET stripe_session_id = ?
     WHERE scope = ? AND attempt_id = ?`,
  ).bind(session.id, scope, row.attempt_id).run()

  if (!samePackage) return protectedCheckout(env, scope, accountId, eventId, params)

  if (session.status !== 'open' || !session.url) {
    throw new Error('Your checkout is no longer open. Please try again.')
  }

  return session
}

export async function cancelEventCheckout(env, account, event) {
  const scope = `event:${event.id}`

  const row = await env.DB.prepare(
    `SELECT * FROM checkout_sessions
     WHERE scope = ? AND account_id = ? LIMIT 1`,
  ).bind(scope, account.id).first()

  if (!row) return

  if (!row.stripe_session_id) {
    throw new Error(
      'Checkout is still being prepared. Please try again shortly.'
    )
  }

  let session = await stripe(
    env, 'GET',
    `/checkout/sessions/${row.stripe_session_id}`,
  )

  if (session.status === 'open') {
    session = await stripe(
      env, 'POST',
      `/checkout/sessions/${row.stripe_session_id}/expire`,
      {},
      `cancel-${row.attempt_id}`,
    )
  }

  if (session.status !== 'expired') {
    throw new Error(
      'This checkout has completed or is processing. It cannot be cancelled.'
    )
  }

  await env.DB.prepare(
    `DELETE FROM checkout_sessions
     WHERE scope = ? AND attempt_id = ?`,
  ).bind(scope, row.attempt_id).run()
}

export async function eventCheckout(env, account, event, quote) {
  const customer = await stripeCustomer(env, account)
  const label = quote.staffDiscountPercent ? `Up to ${quote.guests} guests (${quote.staffDiscountPercent}% staff discount)` : quote.payPence < quote.fullPence
    ? `Up to ${quote.guests} guests (difference with your yearly pass)`
    : `Up to ${quote.guests} guests`
  const session = await protectedCheckout(
    env, `event:${event.id}`, account.id, event.id, {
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
    metadata: { kind: 'event', account_id: account.id, event_id: String(event.id), tier_guests: String(quote.guests), ...(quote.passPeriodKey ? { pass_period_key: quote.passPeriodKey } : {}) },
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
  const session = await protectedCheckout(
    env, `pass:${account.id}`, account.id, null, {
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
        product_data: { name: 'Yearly pass', description: `${PASS.eventLimit} events per paid subscription year, up to ${PASS.maxGuests} guests each`, ...productTax(env) },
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
  if (subscription.metadata?.kind !== 'pass') return false
  const account = await env.DB.prepare(`SELECT id, pass_until, pass_period_start FROM accounts
    WHERE stripe_customer_id=? AND stripe_subscription_id=? AND id=? LIMIT 1`)
    .bind(subscription.customer,subscription.id,subscription.metadata?.account_id || '').first()
  if (!account) return false
  const now = new Date().toISOString()
  if (['canceled','unpaid','incomplete_expired'].includes(subscription.status)) {
    await env.DB.prepare(`UPDATE accounts SET pass_until=CASE WHEN pass_until>? THEN ? ELSE pass_until END,
      pass_renews=0 WHERE id=? AND stripe_subscription_id=?`).bind(now,now,account.id,subscription.id).run()
    return false
  }
  if (!['active','past_due'].includes(subscription.status)) return false
  const item = subscription.items?.data?.[0]
  const startSeconds = subscription.current_period_start || item?.current_period_start
  const endSeconds = subscription.current_period_end || item?.current_period_end
  const start = startSeconds ? new Date(startSeconds*1000).toISOString() : null
  const end = periodEnd(subscription)
  const renews = (subscription.cancel_at_period_end || subscription.cancel_at) ? 0 : 1
  const invoiceId = typeof subscription.latest_invoice === 'string' ? subscription.latest_invoice : subscription.latest_invoice?.id
  let paid = false
  if (start && end && invoiceId) {
    const invoice = await stripe(env,'GET',`/invoices/${invoiceId}`)
    const subId = invoice.subscription || invoice.parent?.subscription_details?.subscription
    paid = invoice.status === 'paid' && subId === subscription.id &&
      Boolean(invoice.lines?.data?.some(line => line.period?.start === startSeconds && line.period?.end === endSeconds &&
        (line.subscription === subscription.id || line.type === 'subscription' ||
         line.parent?.subscription_item_details?.subscription === subscription.id)))
  }
  if (paid) {
    await env.DB.prepare(`UPDATE accounts SET pass_until=?,pass_period_start=?,pass_renews=?
      WHERE id=? AND stripe_subscription_id=? AND (pass_period_start IS NULL OR pass_period_start<=?)`)
      .bind(end,start,renews,account.id,subscription.id,start).run()
  } else {
    await env.DB.prepare(`UPDATE accounts SET pass_renews=? WHERE id=? AND stripe_subscription_id=?`)
      .bind(renews,account.id,subscription.id).run()
  }
  return paid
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
  if (!eventId || !tier || session.payment_status !== 'paid') return

  const owner = await env.DB.prepare(
    `SELECT 1
     FROM events e
     JOIN event_members m ON m.event_id = e.id
     JOIN accounts a ON a.id = m.account_id
     WHERE e.id = ?
       AND m.role = 'owner'
       AND m.account_id = ?
       AND a.stripe_customer_id = ?
     LIMIT 1`
  ).bind(
    eventId,
    session.metadata.account_id,
    session.customer
  ).first()

  if (!owner) {
    throw new Error('Payment does not match the event owner.')
  }
  // Going live is safe to repeat; the payment record makes sure the emails
  // only go once, even if Stripe sends this notification again.
  const already = await env.DB.prepare('SELECT 1 FROM payments WHERE stripe_id=?').bind(session.id).first()
  if (already) {
    await env.DB.prepare('DELETE FROM checkout_sessions WHERE event_id=? AND stripe_session_id=?').bind(eventId,session.id).run()
    return
  }
  const reservation = await env.DB.prepare(`SELECT * FROM checkout_sessions
    WHERE event_id=? AND account_id=? AND stripe_session_id=?`).bind(eventId,session.metadata.account_id,session.id).first()
  if (!reservation) throw new Error('Paid event checkout reservation not confirmed.')
  const expected = JSON.parse(reservation.params_json)
  if (session.currency !== 'gbp' || session.amount_total !== expected.line_items?.[0]?.price_data?.unit_amount ||
      String(tier.guests) !== expected.metadata?.tier_guests ||
      (session.metadata?.pass_period_key || null) !== reservation.pass_period_key) {
    throw new Error('Paid checkout does not match reservation.')
  }
  const wentLive = await makeLive(env,eventId,'card',tier.guests,session.metadata.account_id,session.id)
  if (!wentLive) {
    const current = await env.DB.prepare('SELECT status,paid_via,tier_guests FROM events WHERE id=?').bind(eventId).first()
    if (current?.status !== 'live' || current.paid_via !== 'card' || Number(current.tier_guests) !== tier.guests) {
      throw new Error('Payment received but event activation needs investigation.')
    }
  }
  const freshPayment = await recordPayment(env, session.id, { kind: 'event', accountId: session.metadata.account_id, eventId, amount: session.amount_total })
  await env.DB.prepare('DELETE FROM checkout_sessions WHERE event_id=? AND stripe_session_id=?').bind(eventId,session.id).run()
  if (!freshPayment) return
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

async function cancelPreviousEventCheckouts(env, accountId) {
  const { results = [] } = await env.DB.prepare(
    `SELECT e.id
     FROM checkout_sessions c
     JOIN events e ON e.id = c.event_id
     WHERE c.account_id = ?
       AND e.status = 'draft'`
  ).bind(accountId).all()

  for (const event of results) {
    try {
      await cancelEventCheckout(
        env,
        { id: accountId },
        event
      )
    } catch (err) {
      // Preserve completed, processing or unresolved payments.
      console.log(
        `[stripe] Checkout ${event.id} retained: ${err.message}`
      )
    }
  }
}

async function passStarted(env, session) {
  if (session.payment_status !== 'paid') return

  const owner = await env.DB.prepare(
    `SELECT id FROM accounts
     WHERE id = ? AND stripe_customer_id = ?
     LIMIT 1`
  ).bind(
    session.metadata?.account_id || '',
    session.customer || ''
  ).first()

  if (!owner) {
    throw new Error('Subscription does not match the account.')
  }

  if (session.customer && session.metadata?.account_id) {
    await env.DB.prepare(`UPDATE accounts SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?`)
      .bind(session.customer, session.metadata.account_id).run()
  }
  if (!session.subscription) {
    throw new Error('Paid pass has no subscription.')
  }

  const recorded = await env.DB.prepare(
    `SELECT 1 FROM payments WHERE stripe_id = ? LIMIT 1`
  ).bind(session.id).first()

  if (recorded) return

  const reservation = await env.DB.prepare(
    `SELECT 1 FROM checkout_sessions
     WHERE scope = ?
       AND account_id = ?
       AND stripe_session_id = ?
     LIMIT 1`
  ).bind(
    `pass:${session.metadata.account_id}`,
    session.metadata.account_id,
    session.id
  ).first()

  if (!reservation) {
    throw new Error('Pass checkout reservation not confirmed.')
  }

  const subscription = await stripe(
    env, 'GET', `/subscriptions/${session.subscription}`
  )

  if (
    subscription.customer !== session.customer ||
    subscription.metadata?.kind !== 'pass' ||
    subscription.metadata?.account_id !== session.metadata.account_id
  ) {
    throw new Error('Subscription ownership mismatch.')
  }

  await env.DB.prepare(
    `UPDATE accounts SET pass_period_start = CASE WHEN stripe_subscription_id = ? THEN pass_period_start ELSE NULL END, stripe_subscription_id = ?
     WHERE id = ?
       AND stripe_customer_id = ?
       AND (
         stripe_subscription_id = ?
         OR pass_until IS NULL
         OR pass_until <= ?
       )`
  ).bind(
    subscription.id,
    subscription.id,
    session.metadata.account_id,
    session.customer,
    subscription.id,
    new Date().toISOString()
  ).run()

  if (!(await updatePass(env, subscription))) {
    throw new Error('Paid subscription period not yet confirmed.')
  }

  const passAccount = await env.DB.prepare(
    `SELECT pass_until FROM accounts WHERE id = ?`
  ).bind(session.metadata?.account_id).first()

  if (
    passAccount?.pass_until &&
    passAccount.pass_until > new Date().toISOString()
  ) {
    await cancelPreviousEventCheckouts(
      env,
      session.metadata.account_id
    )
  }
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
  const mode = stripeMode(env)

  if (!mode || !paymentsOn(env) ||
      event.livemode !== (mode === 'live')) {
    console.log('[stripe] Rejected payment environment mismatch')
    return new Response('Payment environment mismatch', { status: 400 })
  }

  const object = event.data?.object || {}

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      if (object.metadata?.kind === 'event') await eventPaid(env, object)
      if (object.metadata?.kind === 'pass') await passStarted(env, object)
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted' || event.type === 'customer.subscription.created') {
      if (object.metadata?.kind === 'pass' && object.id) {
        const current = await stripe(
          env, 'GET', `/subscriptions/${object.id}`
        )
        await updatePass(env, current)
      }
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
