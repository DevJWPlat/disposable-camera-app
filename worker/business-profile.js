const defaults={name:'Online Disposable Camera',email:'',website:'https://onlinedisposablecamera.co.uk',phone:'',address:'',instagram:'',facebook:''}
const limits={name:120,email:254,website:500,phone:50,address:1000,instagram:500,facebook:500}
export async function businessProfile(env){
 const row=await env.DB.prepare('SELECT profile_json,updated_at FROM business_profile WHERE id=1').first()
 return {profile:row?JSON.parse(row.profile_json):{...defaults},updatedAt:row?.updated_at||null}
}
export async function saveBusinessProfile(env,account,body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('Invalid business profile.')
 const profile={}
 for(const [key,max] of Object.entries(limits)){
  if(typeof body[key]!=='string'||body[key].length>max)throw new Error('Invalid '+key+'.')
  profile[key]=body[key].trim()
 }
 if(!profile.name)throw new Error('Enter a business name.')
 if(profile.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email))throw new Error('Enter a valid email address.')
 for(const key of ['website','instagram','facebook']){
  if(!profile[key])continue
  let url;try{url=new URL(profile[key])}catch{throw new Error('Enter a valid '+key+' URL.')}
  if(url.protocol!=='https:'||url.username||url.password)throw new Error('Use an HTTPS URL for '+key+'.')
 }
 await env.DB.prepare(`INSERT INTO business_profile(id,profile_json,updated_at,updated_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET profile_json=excluded.profile_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(JSON.stringify(profile),new Date().toISOString(),String(account.id)).run()
 return businessProfile(env)
}
