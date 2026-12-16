export const standardDefaults={theme:'',tierGuests:50,unlockDays:1,unlockTime:'09:00'}
export async function eventDefaults(env){
 const row=await env.DB.prepare('SELECT defaults_json,updated_at FROM event_defaults WHERE id=1').first()
 return {defaults:row?JSON.parse(row.defaults_json):{...standardDefaults},updatedAt:row?.updated_at||null}
}
export async function saveEventDefaults(env,account,body){
 if(!body||!['','classic-editorial','soft-film','after-dark'].includes(body.theme)||![25,50,100,175,250].includes(body.tierGuests)||!Number.isInteger(body.unlockDays)||body.unlockDays<0||body.unlockDays>7||typeof body.unlockTime!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(body.unlockTime))throw new Error('Invalid event defaults.')
 const defaults={theme:body.theme,tierGuests:body.tierGuests,unlockDays:body.unlockDays,unlockTime:body.unlockTime}
 await env.DB.prepare(`INSERT INTO event_defaults(id,defaults_json,updated_at,updated_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET defaults_json=excluded.defaults_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by`).bind(JSON.stringify(defaults),new Date().toISOString(),String(account.id)).run()
 return eventDefaults(env)
}
