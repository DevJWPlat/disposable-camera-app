// Invitations never authenticate a user. The recipient signs in normally first.
export async function pendingInvite(env, account) {
 if (String(env.STAFF_ACCESS_ENABLED || '') !== 'true' || !account?.id || !account?.email) return false
 return !!await env.DB.prepare('SELECT 1 FROM founder_team WHERE email=? COLLATE NOCASE AND active=1 AND legacy_access=0 AND accepted_at IS NULL').bind(account.email).first()
}
export async function acceptInvite(env, account) {
 if (!await pendingInvite(env, account)) return false
 const result=await env.DB.prepare(`UPDATE founder_team SET accepted_at=?,updated_by=? WHERE email=? COLLATE NOCASE AND active=1 AND legacy_access=0 AND accepted_at IS NULL`).bind(new Date().toISOString(),String(account.id),account.email).run()
 return !!result.meta.changes
}
export async function sendTeamInvite(env, account, body) {
 const email=String(body.email||'').trim().toLowerCase()
 const member=await env.DB.prepare('SELECT email FROM founder_team WHERE email=? COLLATE NOCASE AND active=1 AND legacy_access=0 AND accepted_at IS NULL').bind(email).first()
 if (!member) throw new Error('No pending invitation for this member.')
 const local=String(env.CHECKOUT_RETURN_ORIGIN||'')==='http://127.0.0.1:8790' && env.STRIPE_MODE==='test'
 const link=(local?'http://127.0.0.1:8790':'https://app.onlinedisposablecamera.co.uk')+'/founder'
 // Local testing never sends real email, even if a Resend key exists.
 if (local) return {delivery:'local-preview',link}
 if (String(env.STAFF_ACCESS_ENABLED||'')!=='true') throw new Error('Staff access is not enabled.')
 if (!env.RESEND_API_KEY) throw new Error('Email delivery is not configured.')
 const now=new Date().toISOString(), cutoff=new Date(Date.now()-15*60000).toISOString()
 const claim=await env.DB.prepare('UPDATE founder_team SET invite_attempt_at=? WHERE email=? COLLATE NOCASE AND active=1 AND accepted_at IS NULL AND legacy_access=0 AND (invite_attempt_at IS NULL OR invite_attempt_at<?)').bind(now,email,cutoff).run()
 if (!claim.meta.changes) throw new Error('Please allow 15 minutes before sending another invitation.')
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.NOTIFY_FROM||'Online Disposable Camera <hello@onlinedisposablecamera.co.uk>',to:[email],subject:'Join the Online Disposable Camera team',text:`You have been invited to join the Online Disposable Camera team. Sign in using this email address and accept your invitation at ${link}. If you were not expecting this invitation, ignore this email.`})})
 if (!response.ok) throw new Error('Invitation email could not be sent.')
 await env.DB.batch([env.DB.prepare('UPDATE founder_team SET invited_at=? WHERE email=? COLLATE NOCASE').bind(now,email),env.DB.prepare("INSERT INTO founder_audit(actor_id,action,target) VALUES(?,'team.invitation_sent',?)").bind(String(account.id),email)])
 return {delivery:'submitted',link}
}
export async function listAudit(env) {
 return (await env.DB.prepare('SELECT h.id,h.action,h.target,h.details,h.created_at,a.email AS actor_email FROM founder_audit h LEFT JOIN accounts a ON a.id=h.actor_id ORDER BY h.id DESC LIMIT 100').all()).results
}
