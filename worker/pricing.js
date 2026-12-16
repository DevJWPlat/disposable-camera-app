// Prices for self-serve events and the yearly pass. One place for the
// numbers: the account pages read them from /api/account/pricing.

export const TIERS = [
  { guests: 25, pence: 1499 },
  { guests: 50, pence: 2499 },
  { guests: 100, pence: 3999 },
  { guests: 175, pence: 5499 },
  { guests: 250, pence: 6999 },
]

// Yearly pass: unlimited events up to 100 guests each. A bigger event pays
// the difference between its price and the 100-guest price.
export const PASS = { pence: 14900, maxGuests: 100, eventLimit: 30 }

// Draft events can take this many test photos, which are never kept.
export const PREVIEW_SHOTS = 5

export function tierFor(guests) {
  return TIERS.find((t) => t.guests === Number(guests)) || null
}

export function hasPass(account, now = new Date()) {
  return Boolean(account?.passUntil && account.passUntil > now.toISOString())
}

// What going live costs for this event's guest tier.
export function quote(guests, withPass) {
  const tier = tierFor(guests)
  if (!tier) return null
  const covered = tierFor(PASS.maxGuests).pence
  const payPence = withPass ? Math.max(0, tier.pence - covered) : tier.pence
  return { guests: tier.guests, fullPence: tier.pence, payPence, includedInPass: withPass && payPence === 0 }
}

// A paid billing period is established from Stripe; founders never need Stripe.
export async function passState(env, account) {
  const a = await env.DB.prepare('SELECT * FROM odc_pass_state WHERE id = ?').bind(account.id).first()
  if (!a) throw new Error('Account unavailable.')
  const founder = Number(a.founder_access) === 1
  const active = founder || Number(a.active) === 1
  const used = Number(a.used || 0)
  const reserved = Number(a.reserved || 0)
  const syncing = active && !founder && !a.period_key
  return {
    founder, active, syncing, periodKey: a.period_key,
    used, reserved, eventLimit: Number(a.event_limit), remaining: founder ? null : Math.max(0, Number(a.event_limit) - used),
    available: founder ? null : Math.max(0, Number(a.event_limit) - used - reserved),
    until: founder ? null : a.pass_until, renews: !founder && Number(a.pass_renews) === 1,
    eligible: founder || (active && !syncing && used < Number(a.event_limit)),
  }
}

// Staff discounts apply only to additional paid events, not pass upgrades.
// This SQL expression is shared with the atomic checkout reservation guard.
export function staffDiscountSQL(env, tier, accountId) {
  if (String(env.STAFF_ACCESS_ENABLED || '') !== 'true') return '0'
  return `(COALESCE((SELECT b.discount_percent FROM staff_allowance b JOIN accounts sa ON sa.email=b.email COLLATE NOCASE
    WHERE sa.id=${accountId} AND sa.founder_access=0 AND b.enabled=1
      AND (b.expires_at IS NULL OR b.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      AND (${tier}>b.max_guests OR (b.unlimited=0 AND (SELECT COUNT(*) FROM staff_redemptions r WHERE r.email=b.email AND r.period_year=b.period_year)>=b.annual_events))
    LIMIT 1),0))`
}
export async function accountQuote(env, guests, account) {
  const state = await passState(env, account)
  const q = quote(guests, state.eligible)
  if (!q) return null
  if (state.founder) return { ...q, payPence: 0, includedInPass: true }
  if (q.payPence < q.fullPence) return { ...q, passPeriodKey: state.periodKey }
  const row = String(env.STAFF_ACCESS_ENABLED || '') === 'true' ? await env.DB.prepare(`SELECT ${staffDiscountSQL(env, 'CAST(? AS INTEGER)', '?')} AS discount`).bind(account.id, q.guests).first() : null
  const discount = Number(row?.discount || 0)
  return { ...q, payPence: Math.round(q.fullPence * (100-discount)/100), staffDiscountPercent: discount, passPeriodKey: null }
}

// Puts a draft live. All guards are evaluated within the D1 batch.
export async function makeLive(env, eventId, via, tierGuests = null, accountId = null, sessionId = null) {
  const now = new Date().toISOString()
  let guard = ''
  let args = []
  if (via === 'pass') {
    guard = `AND (SELECT COUNT(*) FROM event_members WHERE event_id=events.id AND role='owner')=1
      AND EXISTS (SELECT 1 FROM event_members m JOIN odc_pass_state a ON a.id=m.account_id
        WHERE m.event_id=events.id AND m.role='owner' AND a.id=?
          AND (a.founder_access=1 OR (a.active=1 AND a.period_key IS NOT NULL
            AND events.tier_guests<=100 AND a.used+a.reserved<a.event_limit)))
      AND NOT EXISTS (SELECT 1 FROM checkout_sessions WHERE event_id=events.id)`
    args = [accountId]
  } else if (via === 'card') {
    guard = `AND EXISTS (SELECT 1 FROM checkout_sessions c
      WHERE c.event_id=events.id AND c.account_id=? AND c.stripe_session_id=?)`
    args = [accountId, sessionId]
  }
  const condition = `id=? AND status='draft' AND is_active=1 AND purged_at IS NULL ${guard}`
  const results = await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE event_id=? AND EXISTS
      (SELECT 1 FROM events WHERE ${condition})`).bind(eventId,eventId,...args),
    env.DB.prepare(`UPDATE events SET status='live', paid_at=COALESCE(paid_at,?), paid_via=?,
      tier_guests=COALESCE(?,tier_guests), updated_at=? WHERE ${condition}`)
      .bind(now,via,tierGuests,now,eventId,...args),
  ])
  return Boolean(results[1]?.meta?.changes)
}
