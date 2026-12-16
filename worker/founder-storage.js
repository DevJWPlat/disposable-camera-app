export async function founderStorage(env,url) {
 const q=(url.searchParams.get('q')||'').trim().slice(0,150)
 const filter=url.searchParams.get('status')||'all', page=Number(url.searchParams.get('page')||1)
 if (!['all','due','expired','retained','unscheduled','purged'].includes(filter)||!Number.isInteger(page)||page<1||page>10000) return null
 const now=new Date().toISOString(), soon=new Date(Date.now()+30*86400000).toISOString()
 const base=`WITH records AS (SELECT e.id,e.title,e.slug,e.storage_until,e.purged_at,e.status AS event_status,(SELECT COUNT(*) FROM photos p WHERE p.event_id=e.id) AS photo_count,(SELECT COUNT(*) FROM photos p WHERE p.event_id=e.id AND p.thumbnail_r2_key IS NOT NULL AND p.thumbnail_r2_key!='') AS thumbnail_count, CASE WHEN e.purged_at IS NOT NULL THEN 'purged' WHEN e.storage_until IS NULL OR e.storage_until='' THEN 'unscheduled' WHEN julianday(e.storage_until) IS NULL THEN 'unscheduled' WHEN julianday(e.storage_until)<=julianday(?) THEN 'expired' WHEN julianday(e.storage_until)<=julianday(?) THEN 'due' ELSE 'retained' END AS retention FROM events e)`
 const where=` WHERE (?='all' OR retention=?) AND (?='' OR instr(lower(title),lower(?))>0 OR instr(lower(slug),lower(?))>0)`
 const [stats,count,rows]=await env.DB.batch([
 env.DB.prepare(base+` SELECT COUNT(*) AS events,coalesce(sum(photo_count),0) AS photos,coalesce(sum(thumbnail_count),0) AS thumbnails,COUNT(CASE WHEN retention='due' THEN 1 END) AS due,COUNT(CASE WHEN retention='expired' THEN 1 END) AS expired,COUNT(CASE WHEN retention='purged' THEN 1 END) AS purged FROM records`).bind(now,soon),
 env.DB.prepare(base+' SELECT count(*) AS total FROM records'+where).bind(now,soon,filter,filter,q,q,q),
 env.DB.prepare(base+` SELECT * FROM records`+where+` ORDER BY CASE retention WHEN 'expired' THEN 0 WHEN 'due' THEN 1 ELSE 2 END,storage_until,id LIMIT 25 OFFSET ?`).bind(now,soon,filter,filter,q,q,q,(page-1)*25)
 ])
 return {summary:stats.results[0],rows:rows.results,total:count.results[0].total,page,pageSize:25,checkedAt:now}
}
// One bounded, read-only R2 listing. Never return object keys to the browser.
export async function storageSample(env,url) {
 const cursor=url.searchParams.get('cursor')||undefined
 if(cursor && cursor.length>4096) return null
 const result=await env.PHOTOS.list({limit:500,...(cursor?{cursor}:{})})
 return {objects:result.objects.length,bytes:result.objects.reduce((sum,o)=>sum+o.size,0),truncated:result.truncated,cursor:result.truncated?result.cursor:null}
}

// Prefix matches the existing storage cleanup job; includes design assets.
export async function eventStorageSample(env,url) {
 const id=url.searchParams.get('id')||'', cursor=url.searchParams.get('cursor')||undefined
 if(!id || id.length>200 || (cursor && cursor.length>4096)) return null
 const event=await env.DB.prepare('SELECT id FROM events WHERE id=?').bind(id).first()
 if(!event)return null
 const result=await env.PHOTOS.list({prefix:`events/${event.id}/`,limit:500,...(cursor?{cursor}:{})})
 return {objects:result.objects.length,bytes:result.objects.reduce((sum,o)=>sum+o.size,0),truncated:result.truncated,cursor:result.truncated?result.cursor:null}
}
export async function retentionHistory(env,url) {
 const id=url.searchParams.get('id')||''
 return (await env.DB.prepare('SELECT h.previous_expiry,h.new_expiry,h.reason,h.created_at,a.email AS actor_email FROM storage_extensions h LEFT JOIN accounts a ON a.id=h.actor_id WHERE h.event_id=? ORDER BY h.created_at DESC LIMIT 50').bind(id).all()).results
}
export async function extendRetention(env,account,body) {
 if(env.STORAGE_DELETION==='on')throw new Error('Extensions are disabled while automatic deletion is enabled.')
 const id=String(body.id||''), previous=String(body.previousExpiry||''), day=String(body.expiresOn||''), reason=String(body.reason||'').trim()
 if(!id||id.length>200||!previous||previous.length>40||reason.length<3||reason.length>500||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Choose a valid date and enter a reason (3–500 characters).')
 const next=new Date(day+'T23:59:59.999Z')
 if(!Number.isFinite(next.getTime())||next.toISOString().slice(0,10)!==day||next.getTime()<=Date.now()||next.getUTCFullYear()>new Date().getUTCFullYear()+20)throw new Error('Choose a future expiry within 20 years.')
 const current=await env.DB.prepare('SELECT storage_until,purged_at FROM events WHERE id=?').bind(id).first()
 if(!current||current.purged_at||current.storage_until!==previous||!(Date.parse(previous)>Date.now())||next.getTime()<=Date.parse(previous))throw new Error('Only unexpired, unpurged galleries can be extended. Refresh and choose a later date.')
 await env.DB.prepare('INSERT INTO storage_extensions(id,event_id,actor_id,previous_expiry,new_expiry,reason) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),id,String(account.id),previous,next.toISOString(),reason).run()
 return {expiresAt:next.toISOString()}
}
