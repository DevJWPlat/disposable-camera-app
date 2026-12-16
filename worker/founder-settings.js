import { TIERS, PASS, PREVIEW_SHOTS } from './pricing.js'
// Fail closed outside the explicit local test environment.
export function settingsPreview(env,url) {
 return env.STRIPE_MODE==='test' && env.ALLOW_DEV_ACCOUNT==='true' && env.CHECKOUT_RETURN_ORIGIN==='http://127.0.0.1:8790' && url.origin==='http://127.0.0.1:8790'
}
export function settingsSnapshot(env) {
 return {tiers:TIERS.map(({guests,pence})=>({guests,pence})),pass:{pence:PASS.pence,maxGuests:PASS.maxGuests,eventLimit:PASS.eventLimit},previewShots:PREVIEW_SHOTS,platform:{stripeMode:'test',staffAccess:env.STAFF_ACCESS_ENABLED==='true',storageDeletion:env.STORAGE_DELETION==='on',databaseBound:!!env.DB,emailConfigured:!!env.RESEND_API_KEY}}
}
