// Configuration only. No checkout or entitlement logic consumes this table yet.
export async function listBenefits(env) {
 return (await env.DB.prepare('SELECT email,enabled,unlimited,annual_events,max_guests,discount_percent,expires_at,updated_at,allowance_start,(SELECT COUNT(*) FROM staff_redemptions r JOIN staff_allowance b ON b.email=r.email AND b.period_year=r.period_year WHERE r.email=staff_benefits.email) AS used FROM staff_benefits ORDER BY email').all()).results
}
export async function saveBenefits(env,account,body) {
 const email=String(body.email||'').trim().toLowerCase()
 if (!email || email.length>254 || !await env.DB.prepare('SELECT 1 FROM founder_team WHERE email=? COLLATE NOCASE').bind(email).first()) throw new Error('Team member not found.')
 const {enabled,unlimited,annual_events,max_guests,discount_percent}=body
 if(typeof enabled!=='boolean'||typeof unlimited!=='boolean'||!Number.isInteger(annual_events)||annual_events<0||annual_events>1000||![25,50,100,175,250].includes(max_guests)||![0,10,15,20,25,50,75].includes(discount_percent)) throw new Error('Invalid benefit settings.')
 let expires=null
 if(body.expiresOn) {
  if(typeof body.expiresOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.expiresOn)) throw new Error('Use YYYY-MM-DD for expiry.')
  const d=new Date(body.expiresOn+'T23:59:59.999Z')
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==body.expiresOn) throw new Error('Invalid expiry date.')
  expires=d.toISOString()
 }
 if(enabled&&expires&&expires<=new Date().toISOString()) throw new Error('Choose a future expiry date or disable benefits.')
 await env.DB.prepare(`INSERT INTO staff_benefits(email,enabled,unlimited,annual_events,max_guests,discount_percent,expires_at,updated_at,updated_by,allowance_start)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET enabled=excluded.enabled,unlimited=excluded.unlimited,annual_events=excluded.annual_events,max_guests=excluded.max_guests,discount_percent=excluded.discount_percent,expires_at=excluded.expires_at,updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(email,enabled?1:0,unlimited?1:0,annual_events,max_guests,discount_percent,expires,new Date().toISOString(),String(account.id),new Date().toISOString()).run()
}

export async function staffState(env,account) {
 if(String(env.STAFF_ACCESS_ENABLED||'')!=='true'||!account?.id||!account?.email||account.founder_access) return null
 const b=await env.DB.prepare(`SELECT b.*, (SELECT COUNT(*) FROM staff_redemptions r WHERE r.email=b.email AND r.period_year=b.period_year) AS used FROM staff_allowance b WHERE b.email=? COLLATE NOCASE AND b.enabled=1 AND (b.expires_at IS NULL OR b.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`).bind(account.email).first()
 if(!b)return null
 return {discountPercent:Number(b.discount_percent),unlimited:!!b.unlimited,annual:b.annual_events,used:b.used,remaining:b.unlimited?null:Math.max(0,b.annual_events-b.used),maxGuests:b.max_guests,expiresAt:b.expires_at,renewsOn:(()=>{const y=b.period_year+1, md=b.allowance_start.slice(5,10);return String(y)+'-'+(md==='02-29'&&!(y%4===0&&(y%100!==0||y%400===0))?'03-01':md)})()}
}
export async function redeemStaff(env,account,event,body){
 if(!await staffState(env,account))throw new Error('Staff benefit unavailable.')
 const guests=Number(body.guests)
 if(![25,50,100,175,250].includes(guests))throw new Error('Choose a guest package.')
 const result=await env.DB.prepare(`INSERT INTO staff_redemptions(event_id,email,account_id,period_year,tier_guests,redeemed_at) SELECT ?,b.email,?,b.period_year,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM staff_allowance b WHERE b.email=? COLLATE NOCASE`).bind(event.id,account.id,guests,account.email).run()
 if(!result.meta.changes)throw new Error('Staff benefit unavailable.')
}
