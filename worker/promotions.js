export async function listPromotions(env, creator = null) {
  const result = await env.DB.prepare(`SELECT p.code,p.max_guests,p.max_uses,p.email,p.expires_at,p.disabled,p.created_at,
    (SELECT COUNT(*) FROM promo_redemptions r WHERE r.code=p.code) AS used
    FROM promo_codes p WHERE (? IS NULL OR p.created_by=?) ORDER BY p.created_at DESC, p.code LIMIT 200`).bind(creator,creator).all()
  return result.results
}
export async function createPromotion(env, account, body) {
  const code=String(body.code || '').trim().toUpperCase()
  const guests=Number(body.maxGuests), uses=Number(body.maxUses)
  const email=String(body.email || '').trim().toLowerCase() || null
  const expiry=String(body.expiresOn || '').trim()
  if (!/^[A-Z0-9][A-Z0-9-]{5,39}$/.test(code)) throw new Error('Use 6–40 letters, numbers or hyphens.')
  if (![25,50,100,175,250].includes(guests)) throw new Error('Choose a guest package.')
  if (!Number.isInteger(uses)||uses<1||uses>1000) throw new Error('Choose between 1 and 1000 uses.')
  if (email && (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Enter a valid email.')
  let expiresAt=null
  if (expiry) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) throw new Error('Use YYYY-MM-DD for expiry.')
    const d=new Date(expiry+'T23:59:59.999Z')
    if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==expiry || d.getTime()<=Date.now()) throw new Error('Choose a valid future expiry date.')
    expiresAt=d.toISOString()
  }
  const result=await env.DB.prepare(`INSERT INTO promo_codes(code,max_guests,max_uses,email,expires_at,created_by,created_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO NOTHING`).bind(code,guests,uses,email,expiresAt,String(account.id),new Date().toISOString()).run()
  if (!result.meta.changes) throw new Error('That code already exists.')
}
export async function disablePromotion(env, code, creator = null, actor = null) {
  const result=await env.DB.prepare('UPDATE promo_codes SET disabled=1,disabled_by=? WHERE code=? AND (? IS NULL OR created_by=?)').bind(actor,String(code || '').trim().toUpperCase(),creator,creator).run()
  if (creator !== null && !result.meta.changes) throw new Error('Code not available.')
}

// A validation result is informational only; the INSERT trigger rechecks everything.
const eligible = `FROM events e JOIN promo_codes p ON p.code=?
  JOIN event_members m ON m.event_id=e.id AND m.role='owner'
  JOIN accounts a ON a.id=m.account_id
  WHERE e.id=? AND a.id=? AND e.status='draft' AND e.is_active=1 AND e.purged_at IS NULL
    AND e.tier_guests=? AND e.tier_guests IN (25,50,100,175,250) AND e.tier_guests<=p.max_guests
    AND p.disabled=0 AND (p.email IS NULL OR lower(p.email)=lower(a.email))
    AND (p.expires_at IS NULL OR p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    AND (SELECT COUNT(*) FROM promo_redemptions r WHERE r.code=p.code)<p.max_uses
    AND NOT EXISTS (SELECT 1 FROM checkout_sessions c WHERE c.event_id=e.id)
    AND NOT EXISTS (SELECT 1 FROM promo_redemptions r WHERE r.event_id=e.id)`
function promoArgs(account,event,body) {
  const code=String(body.code || '').trim().toUpperCase()
  const guests=Number(body.guests)
  if (!/^[A-Z0-9][A-Z0-9-]{5,39}$/.test(code) || ![25,50,100,175,250].includes(guests))
    throw new Error('Enter a valid code and choose a guest package.')
  return [code,event.id,account.id,guests]
}
async function noPendingCheckout(env,event) {
  if (await env.DB.prepare('SELECT 1 FROM checkout_sessions WHERE event_id=? LIMIT 1').bind(event.id).first())
    throw new Error('Cancel your outstanding card checkout before using a code. If payment is processing, please contact us.')
}
export async function validatePromotion(env,account,event,body) {
  const args=promoArgs(account,event,body)
  await noPendingCheckout(env,event)
  const row=await env.DB.prepare('SELECT p.code '+eligible).bind(...args).first()
  if (!row) throw new Error('This code is not available for your account or selected guest package.')
  return {code:row.code, guests:args[3], payPence:0}
}
export async function redeemPromotion(env,account,event,body) {
  const args=promoArgs(account,event,body)
  await noPendingCheckout(env,event)
  // INSERT and both trigger operations are one SQLite statement/transaction.
  const result=await env.DB.prepare(`INSERT INTO promo_redemptions(event_id,code,account_id,redeemed_at,tier_guests)
    SELECT e.id,p.code,a.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),e.tier_guests ${eligible}`).bind(...args).run()
  if (!result.meta.changes) throw new Error('This code is no longer available. Check your event before trying again.')
}
export async function listRedemptions(env, creator = null) {
  const result=await env.DB.prepare(`SELECT r.code,r.event_id,r.tier_guests,r.redeemed_at,
    a.email,e.title,e.slug FROM promo_redemptions r JOIN promo_codes p ON p.code=r.code LEFT JOIN accounts a ON a.id=r.account_id
    LEFT JOIN events e ON e.id=r.event_id WHERE (? IS NULL OR p.created_by=?) ORDER BY r.redeemed_at DESC LIMIT 200`).bind(creator,creator).all()
  return result.results
}
