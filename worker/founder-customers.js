// Read-only directory. Caller must enforce founderAllowed on every request.
const summary = `SELECT a.id,a.email,a.name,a.created_at,a.last_login_at,a.founder_access,
 a.pass_until,a.pass_renews,a.stripe_subscription_id IS NOT NULL AS has_subscription,
 s.active AS pass_active,s.period_key IS NOT NULL AS has_period,s.used,s.reserved,s.event_limit,
 (SELECT COUNT(*) FROM event_members m JOIN events e ON e.id=m.event_id WHERE m.account_id=a.id AND m.role='owner') AS events,
 (SELECT COUNT(*) FROM event_members m JOIN events e ON e.id=m.event_id WHERE m.account_id=a.id AND m.role='owner' AND e.status='live') AS live_events,
 (SELECT COALESCE(SUM(p.amount_pence),0) FROM payments p WHERE p.account_id=a.id AND substr(p.stripe_id,1,8)='cs_live_') AS gross,
 (SELECT COUNT(*) FROM promo_redemptions r WHERE r.account_id=a.id) AS promo_uses
 FROM accounts a LEFT JOIN odc_pass_state s ON s.id=a.id`
export async function founderCustomers(env, url) {
 const q=(url.searchParams.get('q')||'').trim().slice(0,254).toLowerCase()
 const page=Number(url.searchParams.get('page')||1)
 if (!Number.isSafeInteger(page)||page<1||page>100000) return null
 const where=" WHERE (instr(lower(a.email),?)>0 OR instr(lower(coalesce(a.name,'')),?)>0 OR ?='')"
 const [rows,total]=await env.DB.batch([
  env.DB.prepare(summary+where+' ORDER BY a.created_at DESC,a.id LIMIT 25 OFFSET ?').bind(q,q,q,(page-1)*25),
  env.DB.prepare('SELECT COUNT(*) AS total FROM accounts a'+where).bind(q,q,q)
 ])
 return {customers:rows.results,total:total.results[0].total,page,pageSize:25}
}
export async function founderCustomer(env,id) {
 const customer=await env.DB.prepare(summary+' WHERE a.id=?').bind(id).first()
 if(!customer)return null
 const [events,promotions]=await env.DB.batch([
  env.DB.prepare(`SELECT e.id,e.title,e.slug,e.status,e.tier_guests,e.paid_at,e.paid_via FROM event_members m JOIN events e ON e.id=m.event_id WHERE m.account_id=? AND m.role='owner' ORDER BY e.id DESC LIMIT 100`).bind(id),
  env.DB.prepare(`SELECT r.code,r.redeemed_at,r.tier_guests,e.title FROM promo_redemptions r LEFT JOIN events e ON e.id=r.event_id WHERE r.account_id=? ORDER BY r.redeemed_at DESC LIMIT 100`).bind(id)
 ])
 return {customer,events:events.results,promotions:promotions.results}
}
