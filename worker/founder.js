// Founder business overview. Authentication is provided by handleAccount.
// Separate from the lifetime pass; no configured allowlist means no access.
export function founderAllowed(env, account) {
  const emails = String(env.FOUNDER_ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
  return Boolean(account?.id && account?.email && emails.includes(account.email.toLowerCase()))
}

export async function founderOverview(env, range) {
  const days = { '7': 7, '30': 30, 'all': null }
  if (!Object.hasOwn(days, range)) throw new Error('Invalid date range.')
  const since = days[range] ? new Date(Date.now() - days[range] * 86400000).toISOString() : '0000-01-01'
  const now = new Date().toISOString()
  const [customers, payments, events, subscriptions, photos] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),0) AS recent FROM accounts WHERE founder_access = 0`).bind(since),
    env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN substr(stripe_id,1,8)='cs_live_' THEN amount_pence ELSE 0 END),0) AS gross,
      COALESCE(SUM(CASE WHEN substr(stripe_id,1,8)='cs_live_' AND kind='event' THEN 1 ELSE 0 END),0) AS paid_events,
      COALESCE(SUM(CASE WHEN substr(stripe_id,1,8)='cs_test_' THEN 1 ELSE 0 END),0) AS test_payments
      FROM payments WHERE created_at >= ?`).bind(since),
    env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END),0) AS drafts,
      COALESCE(SUM(CASE WHEN status='live' AND is_active=1 AND purged_at IS NULL THEN 1 ELSE 0 END),0) AS live FROM events`),
    env.DB.prepare(`SELECT COUNT(*) AS active FROM accounts WHERE founder_access=0 AND stripe_subscription_id IS NOT NULL AND pass_until > ?`).bind(now),
    env.DB.prepare(`SELECT COUNT(*) AS total FROM photos`),
  ])
  const first = r => r.results[0] || {}
  return { range, since: days[range] ? since : null, customers: first(customers), payments: first(payments), events: first(events), subscriptions: first(subscriptions), photos: first(photos) }
}
