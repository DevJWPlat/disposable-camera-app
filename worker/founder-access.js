import { founderAllowed } from './founder.js'

// All privileges are derived from the authenticated account on each request.
// The existing owner allowlist is deliberately independent of team records.
const implemented = ['overview','revenue','customers','events','promotions','subscriptions','storage','reports']
const sections = ['overview','customers','events','promotions','subscriptions','storage','reports']
export async function founderAccess(env, account) {
  if (founderAllowed(env, account)) return { founderAdmin:true, staff:false, canAccess:true, permissions:[...implemented,'team','settings'] }
  const denied = { founderAdmin:false, staff:false, canAccess:false, permissions:[] }
  if (String(env.STAFF_ACCESS_ENABLED || '') !== 'true' || !account?.id || !account?.email) return denied
  const row = await env.DB.prepare('SELECT permissions_json FROM founder_team WHERE email=? COLLATE NOCASE AND active=1 AND (legacy_access=1 OR accepted_at IS NOT NULL)').bind(account.email.trim().toLowerCase()).first()
  if (!row) return denied
  let requested
  try { requested=JSON.parse(row.permissions_json) } catch { return denied }
  if (!Array.isArray(requested)) return denied
  const permissions=implemented.filter(p=>requested.includes(p))
  return { founderAdmin:false, staff:true, canAccess:sections.some(p=>permissions.includes(p)), permissions }
}
export const permits = (access, permission) => access.founderAdmin || access.permissions.includes(permission)

// Explicit projections for staff: new DB columns will not silently leak.
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))
export function visibleOverview(data, access) {
  if (access.founderAdmin) return data
  return { range:data.range, since:data.since,
    customers:pick(data.customers,['total','recent']), events:pick(data.events,['total','drafts','live']),
    subscriptions:pick(data.subscriptions,['active']), photos:pick(data.photos,['total']),
    payments:permits(access,'revenue')?pick(data.payments,['gross','paid_events','test_payments']):null }
}
function visibleCustomer(row, access) {
  if (access.founderAdmin) return row
  // Pass and redemption status are customer support information; spending is not.
  const result=pick(row,['id','email','name','created_at','last_login_at','founder_access','pass_until','pass_renews','has_subscription','pass_active','has_period','used','reserved','events','live_events','promo_uses'])
  if (permits(access,'revenue')) result.gross=row.gross
  return result
}
export function visibleCustomers(data, access) {
  return {customers:data.customers.map(r=>visibleCustomer(r,access)),total:data.total,page:data.page,pageSize:data.pageSize}
}
export function visibleCustomerDetail(data, access) {
  if (access.founderAdmin) return data
  const keys=['id','title','slug','status','tier_guests']
  if (permits(access,'revenue')) keys.push('paid_at','paid_via')
  return {customer:visibleCustomer(data.customer,access),events:data.events.map(r=>pick(r,keys)),
    // Raw promo codes can themselves be redeemed, so never disclose another creator's codes via customer history.
    promotions:data.promotions.map(r=>pick(r,['redeemed_at','tier_guests','title']))}
}
export function visibleEvent(row,access) {
  if (access.founderAdmin) return row
  const keys=['id','slug','title','event_date','theme','tier_guests','max_shots','gallery_unlock_at','storage_until','purged_at','created_at','display_status','photo_count']
  if (permits(access,'customers')) keys.push('owners')
  if (permits(access,'revenue')) keys.push('paid_via','paid_at')
  return pick(row,keys)
}
export function visibleEvents(data,access) {
  return {events:data.events.map(r=>visibleEvent(r,access)),total:data.total,page:data.page,totals:data.totals.map(r=>pick(r,['state','total']))}
}
