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
export const PASS = { pence: 14900, maxGuests: 100 }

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

// Puts a draft live. Test sessions from the preview are cleared, so a phone
// used for testing starts with a full roll and isn't counted as a guest.
// Only ever acts on a draft, so running it twice (e.g. Stripe resending a
// notification) can never clear a live event's real guests.
// Returns true if the event was a draft and is now live.
export async function makeLive(env, eventId, via, tierGuests = null) {
  const now = new Date().toISOString()
  const event = await env.DB.prepare(`SELECT status FROM events WHERE id = ? LIMIT 1`).bind(eventId).first()
  if (!event || event.status !== 'draft') return false
  const eligibility = via === 'pass'
    ? `AND tier_guests <= ${PASS.maxGuests}
       AND EXISTS (
         SELECT 1 FROM event_members m
         JOIN accounts a ON a.id = m.account_id
         WHERE m.event_id = events.id
           AND m.role = 'owner'
           AND a.pass_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       )
       AND NOT EXISTS (
         SELECT 1 FROM checkout_sessions
         WHERE event_id = events.id
       )`
    : ''


  const results = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM sessions
       WHERE event_id = ?
         AND EXISTS (
           SELECT 1 FROM events
           WHERE id = ? AND status = 'draft' ${eligibility}
         )`,
    ).bind(eventId, eventId),
    env.DB.prepare(
      `UPDATE events SET status = 'live', paid_at = COALESCE(paid_at, ?), paid_via = ?,
         tier_guests = COALESCE(?, tier_guests), updated_at = ?
       WHERE id = ? AND status = 'draft' ${eligibility}`,
    ).bind(now, via, tierGuests, now, eventId),
  ])
  return Boolean(results[1]?.meta?.changes)
}
