export async function founderReports(env,url,financial) {
 const range=url.searchParams.get('range')||'30'
 if (!['7','30','90','all','month','lastmonth','year','tax','custom'].includes(range)) return null
 const now=new Date(), y=now.getUTCFullYear(), m=now.getUTCMonth()
 let end=now.toISOString(), start=new Date(Date.UTC(y,m,now.getUTCDate()))
 const parseDate=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return null;const d=new Date(v+'T00:00:00.000Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v&&v>='1900-01-01'?d:null}
 if(['7','30','90'].includes(range)) start.setUTCDate(start.getUTCDate()-Number(range)+1)
 if(range==='month')start=new Date(Date.UTC(y,m,1))
 if(range==='lastmonth'){start=new Date(Date.UTC(y,m-1,1));end=new Date(Date.UTC(y,m,1)-1).toISOString()}
 if(range==='year')start=new Date(Date.UTC(y,0,1))
 if(range==='tax')start=new Date(Date.UTC(now>=new Date(Date.UTC(y,3,6))?y:y-1,3,6))
 if(range==='custom'){
  start=parseDate(url.searchParams.get('from'))
  const last=parseDate(url.searchParams.get('to'))
  if(!start||!last||start>last||start>now||last.getUTCFullYear()>y+1)return null
  end=new Date(Math.min(+now,+last+86400000-1)).toISOString()
 }
 const since=range==='all'?'0001-01-01T00:00:00.000Z':start.toISOString()
 const month=range==='all'||(Date.parse(end)-Date.parse(since)>89*86400000), bucket=month?'%Y-%m':'%Y-%m-%d'
 const statements=[
 env.DB.prepare(`SELECT count(*) AS customers FROM accounts WHERE founder_access=0 AND julianday(created_at) BETWEEN julianday(?) AND julianday(?)`).bind(since,end),
 env.DB.prepare(`SELECT count(*) AS created,count(CASE WHEN status='draft' THEN 1 END) AS drafts,count(CASE WHEN status='live' AND is_active=1 AND purged_at IS NULL THEN 1 END) AS live FROM events WHERE julianday(created_at) BETWEEN julianday(?) AND julianday(?)`).bind(since,end),
 env.DB.prepare(`SELECT strftime('${bucket}',created_at) AS period,count(*) AS count FROM accounts WHERE founder_access=0 AND julianday(created_at) BETWEEN julianday(?) AND julianday(?) GROUP BY period ORDER BY period DESC LIMIT 120`).bind(since,end),
 env.DB.prepare(`SELECT strftime('${bucket}',created_at) AS period,count(*) AS count FROM events WHERE julianday(created_at) BETWEEN julianday(?) AND julianday(?) GROUP BY period ORDER BY period DESC LIMIT 120`).bind(since,end)]
 if(financial) statements.push(
 env.DB.prepare(`SELECT coalesce(sum(CASE WHEN substr(stripe_id,1,8)='cs_live_' THEN amount_pence ELSE 0 END),0) AS gross,count(CASE WHEN substr(stripe_id,1,8)='cs_live_' AND kind='event' THEN 1 END) AS event_checkouts,count(CASE WHEN substr(stripe_id,1,8)='cs_live_' AND kind='pass' THEN 1 END) AS pass_checkouts,count(CASE WHEN substr(stripe_id,1,8)='cs_test_' THEN 1 END) AS sandbox FROM payments WHERE julianday(created_at) BETWEEN julianday(?) AND julianday(?)`).bind(since,end),
 env.DB.prepare(`SELECT strftime('${bucket}',created_at) AS period,coalesce(sum(CASE WHEN kind='event' THEN amount_pence ELSE 0 END),0) AS events,coalesce(sum(CASE WHEN kind='pass' THEN amount_pence ELSE 0 END),0) AS passes,coalesce(sum(CASE WHEN kind NOT IN ('event','pass') OR kind IS NULL THEN amount_pence ELSE 0 END),0) AS other FROM payments WHERE substr(stripe_id,1,8)='cs_live_' AND julianday(created_at) BETWEEN julianday(?) AND julianday(?) GROUP BY period ORDER BY period DESC LIMIT 120`).bind(since,end))
 const performanceStatements=[
 env.DB.prepare(`SELECT tier_guests AS package,count(*) AS created,count(CASE WHEN status='live' AND is_active=1 AND purged_at IS NULL THEN 1 END) AS live FROM events WHERE julianday(created_at) BETWEEN julianday(?) AND julianday(?) GROUP BY tier_guests ORDER BY created DESC,tier_guests`).bind(since,end),
 env.DB.prepare(`SELECT theme,count(*) AS created,count(CASE WHEN status='live' AND is_active=1 AND purged_at IS NULL THEN 1 END) AS live FROM events WHERE julianday(created_at) BETWEEN julianday(?) AND julianday(?) GROUP BY theme ORDER BY created DESC,theme LIMIT 100`).bind(since,end),
 env.DB.prepare(`SELECT count(*) AS total FROM promo_redemptions WHERE julianday(redeemed_at) BETWEEN julianday(?) AND julianday(?)`).bind(since,end),
 env.DB.prepare(`SELECT count(*) AS total FROM staff_redemptions WHERE julianday(redeemed_at) BETWEEN julianday(?) AND julianday(?)`).bind(since,end),
 env.DB.prepare(`SELECT tier_guests AS package,count(*) AS total FROM promo_redemptions WHERE julianday(redeemed_at) BETWEEN julianday(?) AND julianday(?) GROUP BY tier_guests ORDER BY total DESC,tier_guests`).bind(since,end),
 env.DB.prepare(`SELECT tier_guests AS package,count(*) AS total FROM staff_redemptions WHERE julianday(redeemed_at) BETWEEN julianday(?) AND julianday(?) GROUP BY tier_guests ORDER BY total DESC,tier_guests`).bind(since,end)]
 const results=await env.DB.batch([...statements,...performanceStatements])
 const r=results.slice(0,statements.length), perf=results.slice(statements.length)
 const performance={packages:perf[0].results,themes:perf[1].results,promoTotal:perf[2].results[0].total,staffTotal:perf[3].results[0].total,promoPackages:perf[4].results,staffPackages:perf[5].results}
 return {performance,range,since:range==='all'?null:since,checkedAt:end,bucket:month?'month':'day',customers:r[0].results[0],events:r[1].results[0],customerSeries:r[2].results.reverse(),eventSeries:r[3].results.reverse(),financial:financial?{summary:r[4].results[0],series:r[5].results.reverse()}:null}
}
