// Read-only, bounded checks. Never repair billing records automatically.
export async function reconcileStripe(env,url) {
 const mode=env.STRIPE_MODE, key=String(env.STRIPE_SECRET_KEY||'')
 if (!['test','live'].includes(mode)||!new RegExp('^(sk|rk)_'+mode+'_').test(key)) throw new Error('Stripe mode and key do not match, or Stripe is not configured.')
 const cursor=url.searchParams.get('cursor')||''
 const kind=url.searchParams.get('kind')||'subscriptions'
 if (!['subscriptions','payments'].includes(kind)||cursor.length>150|| (cursor&&!/^(sub|cs)_[A-Za-z0-9_]+$/.test(cursor))) throw new Error('Invalid check parameters.')
 const live=mode==='live', issues=[]
 async function get(path) {
  const response=await fetch('https://api.stripe.com/v1'+path,{headers:{Authorization:'Bearer '+key}})
  if (!response.ok) throw new Error('Stripe read failed (HTTP '+response.status+'). Check restricted key read permissions.')
  const data=await response.json()
  return data
 }
 const params=new URLSearchParams({limit:'20'})
 if(cursor)params.set('starting_after',cursor)
 if(kind==='subscriptions')params.set('status','all')
 const list=await get('/'+(kind==='subscriptions'?'subscriptions':'checkout/sessions')+'?'+params)
 let checked=0,matched=0,skipped=0
 for(const item of list.data||[]) {
  if(item.livemode!==live)throw new Error('Stripe returned a different environment. Check stopped.')
  const meta=item.metadata||{}
  if(kind==='subscriptions'&&meta.kind!=='pass'){skipped++;continue}
  if(kind==='payments'&&(!['event','pass'].includes(meta.kind)||item.payment_status!=='paid')){skipped++;continue}
  checked++
  const reasons=[]
  if(kind==='subscriptions') {
   const rows=(await env.DB.prepare('SELECT id,email,stripe_customer_id,stripe_subscription_id,pass_until,pass_renews FROM accounts WHERE stripe_subscription_id=? OR id=? LIMIT 3').bind(item.id,String(meta.account_id||'')).all()).results
   const row=rows.find(r=>r.stripe_subscription_id===item.id)
   const active=['active','trialing','past_due'].includes(item.status)
   const ended=['canceled','unpaid','incomplete_expired'].includes(item.status)
   if(!row){if(active)reasons.push('Active Stripe subscription is not linked to a local account');else skipped++}
   else {
    if(rows.filter(r=>r.stripe_subscription_id===item.id).length>1)reasons.push('Subscription linked to multiple accounts')
    if(row.stripe_customer_id!==item.customer|| (meta.account_id&&String(row.id)!==String(meta.account_id)))reasons.push('Account or Stripe customer mismatch')
    const end=item.current_period_end||item.items?.data?.[0]?.current_period_end
    const localEnd=Date.parse(row.pass_until||'')
    if(active&&end&&(!Number.isFinite(localEnd)||Math.abs(localEnd-end*1000)>1000))reasons.push('Paid period end differs')
    if(active&&Number(row.pass_renews)!==(item.cancel_at_period_end?0:1))reasons.push('Renewal setting differs')
    if(ended&&(localEnd>Date.now()||Number(row.pass_renews)===1))reasons.push('Ended subscription still has local entitlement')
   }
   if(!row&&!active){checked--;continue}
  } else {
   const rows=(await env.DB.prepare('SELECT stripe_id,account_id,event_id,kind,amount_pence FROM payments WHERE stripe_id=? LIMIT 3').bind(item.id).all()).results
   if(!rows.length)reasons.push('Paid Stripe checkout missing locally')
   if(rows.length>1)reasons.push('Duplicate local payment records')
   const row=rows[0]
   if(row){if(Number(row.amount_pence)!==item.amount_total||item.currency!=='gbp')reasons.push('Amount or currency differs');if(String(row.account_id)!==String(meta.account_id)||row.kind!==meta.kind||(meta.kind==='event'&&String(row.event_id)!==String(meta.event_id)))reasons.push('Payment ownership or type differs')}
  }
  if(reasons.length)issues.push({id:item.id,accountId:String(meta.account_id||''),status:item.status,reasons});else matched++
 }
 return {mode,kind,checked,matched,skipped,issues,checkedAt:new Date().toISOString(),next:list.has_more?list.data.at(-1)?.id||null:null}
}
