// Founder-only team records. Staff access is resolved by founder-access.js on every request.
const permissions = ['overview','revenue','customers','events','promotions','subscriptions','storage','reports']
export async function listTeam(env) {
 return (await env.DB.prepare('SELECT t.email,t.display_name,t.role,t.permissions_json,t.active,t.created_at,t.updated_at,t.accepted_at,t.invited_at,t.legacy_access,a.last_login_at FROM founder_team t LEFT JOIN accounts a ON lower(a.email)=lower(t.email) ORDER BY t.active DESC,t.email LIMIT 500').all()).results.map(({permissions_json,...r})=>({...r,permissions:JSON.parse(permissions_json)}))
}
export async function saveTeam(env,body,actor) {
 const email=String(body.email||'').trim().toLowerCase()
 const name=String(body.display_name||'').trim()
 const role=body.role
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length>100) throw new Error('Enter a valid email and name.')
 if(String(env.FOUNDER_ADMIN_EMAILS||'').split(',').some(e=>e.trim().toLowerCase()===email)) throw new Error('Founder access is managed separately.')
 if(!['manager','support','sales','custom'].includes(role)||!Array.isArray(body.permissions)||body.permissions.some(p=>!permissions.includes(p))||typeof body.active!=='boolean') throw new Error('Invalid team settings.')
 const now=new Date().toISOString()
 const save=env.DB.prepare(`INSERT INTO founder_team(email,display_name,role,permissions_json,active,created_at,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name,role=excluded.role,permissions_json=excluded.permissions_json,active=excluded.active,updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(email,name,role,JSON.stringify([...new Set(body.permissions)]),body.active?1:0,now,now,String(actor.id))
 const statements=[save]
 // An explicit deactivation also revokes personal benefits, atomically.
 // The founder can intentionally re-enable benefits separately afterwards.
 if(!body.active) statements.push(env.DB.prepare('UPDATE staff_benefits SET enabled=0,updated_at=?,updated_by=? WHERE email=? COLLATE NOCASE AND enabled=1').bind(now,String(actor.id),email))
 await env.DB.batch(statements)
}
