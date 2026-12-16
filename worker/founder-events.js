// Read-only event metadata; caller must enforce founderAllowed.
const status = `CASE WHEN e.status='draft' THEN 'draft'
 WHEN e.purged_at IS NOT NULL THEN 'closed'
 WHEN e.status='live' AND e.is_active=1 THEN 'live' ELSE 'closed' END`
const fields = `e.id,e.slug,e.title,e.event_date,e.theme,e.tier_guests,e.max_shots,
 e.paid_via,e.paid_at,e.gallery_unlock_at,e.storage_until,e.purged_at,e.created_at,
 ${status} AS display_status,
 (SELECT group_concat(a.email, ', ') FROM event_members m JOIN accounts a ON a.id=m.account_id WHERE m.event_id=e.id AND m.role='owner') AS owners,
 (SELECT COUNT(*) FROM photos p WHERE p.event_id=e.id) AS photo_count`
export async function founderEvents(env,url,canViewOwners=false) {
 const q=(url.searchParams.get('q')||'').trim().slice(0,254).toLowerCase()
 const state=url.searchParams.get('status')||'all'
 const payment=url.searchParams.get('payment')||'all'
 const page=Number(url.searchParams.get('page')||1)
 if (!['all','live','draft','closed'].includes(state) ||
 !['all','card','pass','promo','staff','founder','manual','none'].includes(payment) ||
 !Number.isSafeInteger(page)||page<1||page>100000) return null
 const where=` WHERE (?='' OR instr(lower(e.title),?)>0 OR instr(lower(e.slug),?)>0
 OR (?=1 AND EXISTS(SELECT 1 FROM event_members m JOIN accounts a ON a.id=m.account_id
 WHERE m.event_id=e.id AND m.role='owner' AND instr(lower(a.email),?)>0)))
 AND (?='all' OR (${status})=?)
 AND (?='all' OR coalesce(nullif(e.paid_via,''),'none')=?)`
 const args=[q,q,q,canViewOwners?1:0,q,state,state,payment,payment]
 const [rows,count,totals]=await env.DB.batch([
 env.DB.prepare('SELECT '+fields+' FROM events e'+where+' ORDER BY e.created_at DESC,e.id DESC LIMIT 25 OFFSET ?').bind(...args,(page-1)*25),
 env.DB.prepare('SELECT COUNT(*) AS total FROM events e'+where).bind(...args),
 env.DB.prepare('SELECT '+status+' AS state,COUNT(*) AS total FROM events e GROUP BY 1')
 ])
 return {events:rows.results,total:count.results[0].total,page,totals:totals.results}
}
export async function founderEvent(env,id) {
 return env.DB.prepare('SELECT '+fields+' FROM events e WHERE e.id=?').bind(id).first()
}
