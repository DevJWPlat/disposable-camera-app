import { PASS } from './pricing.js'
export async function founderSubscriptions(env,url,financial) {
 const q=(url.searchParams.get('q')||'').trim().slice(0,150)
 const filter=url.searchParams.get('status')||'all'
 const page=Number(url.searchParams.get('page')||1)
 if (!['all','renewing','cancelling','expired','syncing'].includes(filter)||!Number.isInteger(page)||page<1||page>10000) return null
 const now=new Date().toISOString(), soon=new Date(Date.now()+30*86400000).toISOString()
 const base=`WITH records AS (SELECT a.id,a.name,a.email,a.pass_until,a.pass_renews,a.stripe_subscription_id,a.stripe_customer_id,s.used,s.reserved,s.event_limit,CASE WHEN s.active=0 THEN 'expired' WHEN s.period_key IS NULL THEN 'syncing' WHEN a.pass_renews=1 THEN 'renewing' ELSE 'cancelling' END AS status FROM accounts a JOIN odc_pass_state s ON s.id=a.id WHERE a.founder_access=0 AND a.stripe_subscription_id IS NOT NULL)`
 const where=`WHERE (?='all' OR status=?) AND (?='' OR instr(lower(email),lower(?))>0 OR instr(lower(coalesce(name,'')),lower(?))>0)`
 const cols='id,name,email,pass_until,status,used,reserved,event_limit'+(financial?',stripe_subscription_id,stripe_customer_id':'')
 const [stats,count,rows]=await env.DB.batch([
 env.DB.prepare(base+` SELECT COUNT(*) AS total,COUNT(CASE WHEN status IN ('renewing','cancelling','syncing') THEN 1 END) AS active,COUNT(CASE WHEN status='renewing' THEN 1 END) AS renewing,COUNT(CASE WHEN status='cancelling' THEN 1 END) AS cancelling,COUNT(CASE WHEN status='expired' THEN 1 END) AS expired,COUNT(CASE WHEN status='syncing' THEN 1 END) AS syncing,COUNT(CASE WHEN status='renewing' AND pass_until>? AND pass_until<=? THEN 1 END) AS due FROM records`).bind(now,soon),
 env.DB.prepare(base+' SELECT COUNT(*) AS total FROM records '+where).bind(filter,filter,q,q,q),
 env.DB.prepare(base+' SELECT '+cols+' FROM records '+where+' ORDER BY CASE WHEN status=\'expired\' THEN 1 ELSE 0 END,pass_until ASC,id LIMIT 25 OFFSET ?').bind(filter,filter,q,q,q,(page-1)*25)
 ])
 const summary=stats.results[0]
 return {summary,financial:financial?{annualPence:summary.renewing*PASS.pence,monthlyPence:Math.round(summary.renewing*PASS.pence/12)}:null,rows:rows.results,total:count.results[0].total,page,pageSize:25,eventLimit:PASS.eventLimit,stripeTest:financial?env.STRIPE_MODE==='test':null}
}

export async function subscriptionDetail(env,id) {
 const row=await env.DB.prepare(`SELECT a.id,a.name,a.email,a.pass_until,s.active,s.period_key,s.used,s.reserved,s.event_limit FROM accounts a JOIN odc_pass_state s ON s.id=a.id WHERE a.id=? AND a.founder_access=0 AND a.stripe_subscription_id IS NOT NULL`).bind(id).first()
 if (!row) return null
 const [grants,usage]=await env.DB.batch([env.DB.prepare('SELECT amount,reason,created_at,period_key=? AS current_period FROM pass_bonus_grants WHERE account_id=? ORDER BY created_at DESC LIMIT 100').bind(row.period_key,id),env.DB.prepare('SELECT u.event_id,u.activated_at,e.title FROM pass_event_usage u LEFT JOIN events e ON e.id=u.event_id WHERE u.account_id=? AND u.period_key=? ORDER BY u.activated_at DESC LIMIT 100').bind(id,row.period_key)])
 const {period_key,...safe}=row
 return {subscription:{...safe,canReceive:!!(row.active&&period_key)},grants:grants.results,usage:usage.results}
}
export async function grantBonus(env,actor,id,body) {
 const amount=Number(body.amount),reason=String(body.reason||'').trim(),key=String(body.requestId||'')
 if (!Number.isInteger(amount)||amount<1||amount>100||!reason||reason.length>500||! /^[a-f0-9-]{36}$/i.test(key)) throw new Error('Enter 1–100 events and a reason.')
 const prior=await env.DB.prepare('SELECT account_id,amount,reason FROM pass_bonus_grants WHERE id=?').bind(key).first()
 if (prior) {if(prior.account_id===id&&prior.amount===amount&&prior.reason===reason)return;throw new Error('Duplicate request.')}
 const result=await env.DB.prepare(`INSERT INTO pass_bonus_grants(id,account_id,period_key,amount,reason,actor_id,created_at) SELECT ?,s.id,s.period_key,?,?,?,? FROM odc_pass_state s WHERE s.id=? AND s.active=1 AND s.founder_access=0 AND s.period_key IS NOT NULL`).bind(key,amount,reason,String(actor.id),new Date().toISOString(),id).run()
 if (!result.meta.changes) throw new Error('No active paid subscription period.')
}
