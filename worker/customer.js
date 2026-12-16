// Customers' own events at app.<APP_DOMAIN>/api/account/... (step 6).
// Every route here already has a signed-in account (see account.js).
//
// New events start as drafts: the owner can design them and try the camera
// with 5 test photos that are never kept. Paying (or the yearly pass) puts
// them live.

import { isReservedSlug } from './builder.js'
import { TIERS, PASS, PREVIEW_SHOTS, tierFor, passState, accountQuote, makeLive } from './pricing.js'
import { paymentsOn, eventCheckout, passCheckout, billingPortal, cancelEventCheckout } from './stripe.js'

import { founderAllowed, founderOverview } from './founder.js'
import { settingsPreview, settingsSnapshot } from './founder-settings.js'
import { businessProfile, saveBusinessProfile } from './business-profile.js'
import { eventDefaults, saveEventDefaults, standardDefaults } from './event-defaults.js'
import { founderReports } from './founder-reports.js'
import { founderStorage, storageSample, eventStorageSample, retentionHistory, extendRetention } from './founder-storage.js'
import { reconcileStripe } from './founder-reconciliation.js'
import { subscriptionDetail, grantBonus, founderSubscriptions } from './founder-subscriptions.js'
import { founderAccess, permits, visibleOverview, visibleCustomers, visibleCustomerDetail, visibleEvents, visibleEvent } from './founder-access.js'
import { listTeam, saveTeam } from './founder-team.js'
import { listBenefits, saveBenefits, staffState, redeemStaff } from './staff-benefits.js'
import { pendingInvite, acceptInvite, sendTeamInvite, listAudit } from './founder-invitations.js'
import { founderEvents, founderEvent } from './founder-events.js'
import { founderCustomers, founderCustomer } from './founder-customers.js'
import { listPromotions, createPromotion, disablePromotion, validatePromotion, redeemPromotion, listRedemptions } from './promotions.js'

const THEMES = new Set(['soft-film', 'after-dark', 'classic-editorial'])
const MAX_DRAFTS = 20
const MAX_PHOTO_BYTES = 8 * 1024 * 1024
// Settings a customer can't set themselves.
const LOCKED_SETTINGS = ['joinUsername']

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}
const fail = (error, status = 400, extra = {}) => json({ ok: false, error, ...extra }, status)

async function readBody(request) {
  try { return await request.json() } catch { return {} }
}

function parseSettings(text) {
  try {
    const v = JSON.parse(text || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

const validDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`))

function isoOrNull(value) {
  if (value == null || value === '') return null
  const t = Date.parse(value)
  return Number.isNaN(t) ? undefined : new Date(t).toISOString()
}

function todayUk() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

function defaultStorageUntil(eventDate) {
  const d = new Date(`${eventDate}T23:59:59.000Z`)
  d.setUTCMonth(d.getUTCMonth() + 3)
  return d.toISOString()
}

export function checkSlug(raw) {
  const slug = String(raw || '').trim().toLowerCase()
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) || slug.includes('--')) {
    return { error: 'Use 3 to 40 letters, numbers or single dashes, starting and ending with a letter or number.' }
  }
  if (isReservedSlug(slug) || /-demo$/.test(slug)) return { error: 'That address is reserved. Try another.' }
  return { slug }
}

const EVENT_COLUMNS = `e.id, e.slug, e.title, e.theme, e.event_date, e.max_shots, e.is_active, e.status, e.tier_guests,
  e.settings_json, e.gallery_unlock_at, e.storage_until, e.purged_at, e.paid_at, e.paid_via`

async function eventHost(env, eventId, slug) {
  const row = await env.DB.prepare(`SELECT hostname FROM event_domains WHERE event_id = ? ORDER BY is_primary DESC LIMIT 1`).bind(eventId).first()
  return row?.hostname || `${slug}.${env.APP_DOMAIN}`
}

function statusOf(e) {
  if (e.purged_at) return 'deleted'
  if (Number(e.is_active) !== 1) return 'closed'
  return e.status || 'live'
}

async function eventView(env, e, account) {
  const counts = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?) AS photos,
            (SELECT COUNT(*) FROM sessions WHERE event_id = ?) AS guests`,
  ).bind(e.id, e.id).first()
  const status = statusOf(e)
  const view = {
    slug: e.slug,
    title: e.title,
    theme: e.theme,
    bespoke: !THEMES.has(e.theme),
    eventDate: e.event_date,
    galleryUnlockAt: e.gallery_unlock_at,
    storageUntil: e.storage_until,
    status,
    tierGuests: e.tier_guests == null ? null : Number(e.tier_guests),
    maxShots: Number(e.max_shots || 25),
    role: e.role,
    host: await eventHost(env, e.id, e.slug),
    settings: parseSettings(e.settings_json),
    photos: Number(counts?.photos || 0),
    guests: Number(counts?.guests || 0),
    paidAt: e.paid_at || null,
    paidVia: e.paid_via || null,
  }
  if (status === 'draft') {
    view.checkoutPending = Boolean(
      await env.DB.prepare(
        `SELECT 1 FROM checkout_sessions
         WHERE event_id = ? LIMIT 1`
      ).bind(e.id).first()
    )
    view.previewShots = PREVIEW_SHOTS
    view.quote = await accountQuote(env, view.tierGuests, account)
  }
  return view
}

async function findMemberEvent(env, slug, accountId) {
  return env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, m.role FROM events e JOIN event_members m ON m.event_id = e.id
     WHERE e.slug = ? AND m.account_id = ? LIMIT 1`,
  ).bind(slug, accountId).first()
}

async function pricing(account, env) {
  const state = await passState(env, account)
  return {
    ok: true, tiers: TIERS,
    pass: { ...state, periodKey: undefined, pence: PASS.pence, maxGuests: PASS.maxGuests, eventLimit: state.eventLimit },
    staff: await staffState(env,account), paymentsOn: paymentsOn(env), previewShots: PREVIEW_SHOTS, founderAdmin: founderAllowed(env, account),
  }
}

const PAYMENTS_OFF = 'Online payment isn’t switched on yet. I’ll email you as soon as you can pay here.'

async function deleteR2Prefix(bucket, prefix) {
  let cursor
  do {
    const page = await bucket.list({ prefix, cursor })
    const keys = page.objects.map((o) => o.key)
    if (keys.length) await bucket.delete(keys)
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
}

export async function handleCustomer(request, env, url, account, path) {
  const method = request.method
  const access = path.startsWith('/founder/') ? await founderAccess(env, account) : null

  if (path === '/founder/promotions' || path === '/founder/promotions/disable') {
    if (!permits(access, 'promotions')) return fail('Not found.', 404)
    const creator = access.founderAdmin ? null : String(account.id)
    if (method === 'GET' && path === '/founder/promotions') {
      const codes = await listPromotions(env, creator)
      let redemptions = await listRedemptions(env, creator)
      if (!access.founderAdmin) redemptions = redemptions.map(({code,event_id,tier_guests,redeemed_at,email,title,slug})=>({code,event_id,tier_guests,redeemed_at,email:permits(access,'customers')?email:null,title:permits(access,'events')?title:null,slug:permits(access,'events')?slug:null}))
      return json({ok:true,codes,redemptions})
    }
    if (method === 'POST') {
      if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
      const origin=request.headers.get('Origin')
      if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
      const body = await readBody(request)
      try {
        if (path.endsWith('/disable')) await disablePromotion(env, body.code, creator, String(account.id))
        else await createPromotion(env, account, body)
      } catch (err) { return fail(err.message) }
      return json({ok:true})
    }
    return fail('Not found.',404)
  }

  if (path === '/founder/customers' || path === '/founder/customer') {
    if (!permits(access, 'customers') || method !== 'GET') return fail('Not found.', 404)
    const founderUrl = new URL(request.url)
    if (path === '/founder/customers') {
      const result = await founderCustomers(env, founderUrl)
      return result ? json({ok:true,...visibleCustomers(result,access)}) : fail('Invalid page.',400)
    }
    const id = founderUrl.searchParams.get('id') || ''
    if (!id || id.length > 128) return fail('Not found.',404)
    const result = await founderCustomer(env,id)
    return result ? json({ok:true,...visibleCustomerDetail(result,access)}) : fail('Not found.',404)
  }

  // Lightweight capability check; never grants access to other endpoints.
  if (path === '/founder/events' || path === '/founder/event') {
    if (!permits(access, 'events') || method !== 'GET') return fail('Not found.', 404)
    if (path === '/founder/events') {
      if (!permits(access,'revenue') && (url.searchParams.get('payment') || 'all') !== 'all') return fail('Not found.',404)
      const result = await founderEvents(env, url, permits(access,'customers'))
      return result ? json({ok:true,...visibleEvents(result,access)}) : fail('Invalid filters.',400)
    }
    const id = Number(url.searchParams.get('id'))
    if (!Number.isSafeInteger(id) || id < 1) return fail('Not found.',404)
    const event = await founderEvent(env,id)
    return event ? json({ok:true,event:visibleEvent(event,access)}) : fail('Not found.',404)
  }

  if (path === '/founder/team') {
    if (!founderAllowed(env, account)) return fail('Not found.',404)
    if (method === 'GET') return json({ok:true,team:await listTeam(env)})
    if (method === 'POST') {
      if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
      const origin=request.headers.get('Origin')
      if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
      try { await saveTeam(env,await readBody(request),account) } catch (err) { return fail(err.message) }
      return json({ok:true})
    }
    return fail('Not found.',404)
  }

  if (path === '/founder/team/benefits') {
    if (!founderAllowed(env,account)) return fail('Not found.',404)
    if (method === 'GET') return json({ok:true,benefits:await listBenefits(env)})
    if (method === 'POST') {
      if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
      const origin=request.headers.get('Origin')
      if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
      try { await saveBenefits(env,account,await readBody(request)) } catch(err) { return fail(err.message) }
      return json({ok:true})
    }
    return fail('Not found.',404)
  }
  if (path === '/founder/team/audit' && method === 'GET') {
    if (!founderAllowed(env,account)) return fail('Not found.',404)
    return json({ok:true,audit:await listAudit(env)})
  }
  if ((path === '/founder/team/invite' || path === '/founder/team/accept') && method === 'POST') {
    if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
    const origin=request.headers.get('Origin')
    if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
    if (path.endsWith('/accept')) {
      if (access.founderAdmin || !await acceptInvite(env,account)) return fail('No pending invitation.',409)
      return json({ok:true})
    }
    if (!founderAllowed(env,account)) return fail('Not found.',404)
    try { return json({ok:true,...await sendTeamInvite(env,account,await readBody(request))}) }
    catch (err) { return fail(err.message) }
  }
  if (path === '/event-defaults' && method === 'GET') {
    return json({ok:true,defaults:settingsPreview(env,url)?(await eventDefaults(env)).defaults:standardDefaults})
  }
  if (path === '/founder/settings/event-defaults') {
    if (!founderAllowed(env,account) || !settingsPreview(env,url)) return fail('Not found.',404)
    if(method==='GET') return json({ok:true,...await eventDefaults(env)})
    if(method!=='POST') return fail('Not found.',404)
    if(request.headers.get('Origin')!==url.origin) return fail('Invalid origin.',403)
    if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
    try{return json({ok:true,...await saveEventDefaults(env,account,await readBody(request))})}catch{return fail('Could not save event defaults. Check your selections.',400)}
  }
  if (path === '/founder/settings/business') {
    if (!founderAllowed(env,account) || !settingsPreview(env,url)) return fail('Not found.',404)
    if(method==='GET') return json({ok:true,...await businessProfile(env)})
    if(method!=='POST') return fail('Not found.',404)
    if(request.headers.get('Origin')!==url.origin) return fail('Invalid origin.',403)
    if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
    try { return json({ok:true,...await saveBusinessProfile(env,account,await readBody(request))}) }
    catch(e){return fail('Could not save business information. Check all fields and try again.',400)}
  }
  if (path === '/founder/settings') {
    if (method !== 'GET' || !founderAllowed(env,account) || !settingsPreview(env,url)) return fail('Not found.',404)
    return json({ok:true,...settingsSnapshot(env)})
  }
  if (path === '/founder/access' && method === 'GET') {
    return json({ ok: true, ...access, settingsPreview: access.founderAdmin && settingsPreview(env,url), invitationPending: !access.founderAdmin && await pendingInvite(env,account) })
  }

  if (path === '/founder/subscriptions/reconcile') {
    if (method !== 'GET' || !founderAllowed(env,account)) return fail('Not found.',404)
    try { return json({ok:true,...await reconcileStripe(env,url)}) }
    catch(e) { return fail(e.message,502) }
  }
  if (path === '/founder/subscriptions/detail') {
    if (!permits(access,'subscriptions')) return fail('Not found.',404)
    const id=url.searchParams.get('id')||''
    if (method === 'POST') {
      if (!founderAllowed(env,account)) return fail('Not found.',404)
      if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
      const origin=request.headers.get('Origin')
      if (origin && origin!==new URL(request.url).origin) return fail('Invalid origin.',403)
      try { await grantBonus(env,account,id,await readBody(request)) } catch(e) { return fail(e.message) }
    } else if (method !== 'GET') return fail('Not found.',404)
    const detail=await subscriptionDetail(env,id)
    return detail?json({ok:true,...detail,canGrant:founderAllowed(env,account)}):fail('Not found.',404)
  }
  if (path === '/founder/subscriptions') {
    if (method !== 'GET' || !permits(access,'subscriptions')) return fail('Not found.',404)
    const result=await founderSubscriptions(env,url,permits(access,'revenue'))
    return result ? json({ok:true,...result}) : fail('Invalid filters.',400)
  }
  if (path === '/founder/storage/event-sample' && method === 'GET') {
    if (!permits(access,'storage')) return fail('Not found.',404)
    const result=await eventStorageSample(env,url)
    return result?json({ok:true,...result}):fail('Invalid event.',400)
  }
  if (path === '/founder/storage/history' && method === 'GET') {
    if (!founderAllowed(env,account)) return fail('Not found.',404)
    return json({ok:true,history:await retentionHistory(env,url)})
  }
  if (path === '/founder/storage/extend' && method === 'POST') {
    if (!founderAllowed(env,account)) return fail('Not found.',404)
    if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
    const origin=request.headers.get('Origin')
    if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
    try { return json({ok:true,...await extendRetention(env,account,await readBody(request))}) }
    catch(err) { return fail(err.message) }
  }
  if (path === '/founder/storage' || path === '/founder/storage/sample') {
    if (method !== 'GET' || !permits(access,'storage')) return fail('Not found.',404)
    const result=path.endsWith('/sample')?await storageSample(env,url):await founderStorage(env,url)
    return result?json({ok:true,...result,canExtend:founderAllowed(env,account)&&env.STORAGE_DELETION!=='on',canManage:founderAllowed(env,account)}):fail('Invalid filters.',400)
  }
  if (path === '/founder/reports') {
    if (method !== 'GET' || !permits(access,'reports')) return fail('Not found.',404)
    const result=await founderReports(env,url,permits(access,'revenue'))
    return result?json({ok:true,...result}):fail('Invalid reporting period.',400)
  }
  if (path === '/founder/overview' && method === 'GET') {
    if (!permits(access, 'overview')) return fail('Not found.', 404)
    const range = url.searchParams.get('range') || '30'
    if (!['7', '30', 'all'].includes(range)) return fail('Invalid date range.')
    return json({ ok: true, overview: visibleOverview(await founderOverview(env, range),access) })
  }

  if (path === '/staff-benefits' && method === 'GET') return json({ok:true,staff:await staffState(env,account)})
  if (path === '/pricing' && method === 'GET') return json(await pricing(account, env))

  if (path === '/pass/checkout' && method === 'POST') {
    if ((await passState(env, account)).active) return fail('Your pass is already active.')
    if (!paymentsOn(env)) return fail(PAYMENTS_OFF, 503, { paymentsOff: true })
    const body = await readBody(request)
    try {
      return json({ ok: true, url: await passCheckout(env, account, String(body.returnPath || '/')) })
    } catch (err) {
      return fail(err.message, 502)
    }
  }

  if (path === '/pass/manage' && method === 'POST') {
    if ((await passState(env, account)).founder) return fail('Your lifetime pass has no subscription to manage.')
    if (!paymentsOn(env)) return fail(PAYMENTS_OFF, 503, { paymentsOff: true })
    try {
      return json({ ok: true, url: await billingPortal(env, account) })
    } catch (err) {
      return fail(err.message, 502)
    }
  }

  if (path === '/slug-check' && method === 'GET') {
    const { slug, error } = checkSlug(url.searchParams.get('slug'))
    if (error) return json({ ok: true, available: false, reason: error })
    const taken = await env.DB.prepare(`SELECT 1 FROM events WHERE slug = ? LIMIT 1`).bind(slug).first()
    return json({ ok: true, available: !taken, slug, reason: taken ? 'That address is taken. Try another.' : '' })
  }

  if (path === '/events' && method === 'GET') {
    const { results = [] } = await env.DB.prepare(
      `SELECT ${EVENT_COLUMNS}, m.role FROM event_members m JOIN events e ON e.id = m.event_id
       WHERE m.account_id = ? ORDER BY e.event_date DESC, e.id DESC`,
    ).bind(account.id).all()
    const events = []
    for (const e of results) {
      const v = await eventView(env, e, account)
      delete v.settings
      events.push(v)
    }
    return json({ ok: true, events })
  }

  if (path === '/events' && method === 'POST') {
    const body = await readBody(request)
    const { slug, error: slugError } = checkSlug(body.slug)
    if (slugError) return fail(slugError)
    const title = String(body.title || '').trim()
    if (!title || title.length > 80) return fail('Give your event a name (up to 80 characters).')
    if (!THEMES.has(body.theme)) return fail('Choose a design.')
    if (!validDate(body.eventDate)) return fail('Choose the date of your event.')
    if (body.eventDate < todayUk()) return fail('The event date is in the past.')
    if (!tierFor(body.tierGuests)) return fail('Choose how many guests you’re expecting.')
    const unlock = isoOrNull(body.galleryUnlockAt)
    if (unlock === undefined) return fail('The gallery opening time isn’t a valid date.')

    const drafts = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM events e JOIN event_members m ON m.event_id = e.id
       WHERE m.account_id = ? AND m.role = 'owner' AND e.status = 'draft'`,
    ).bind(account.id).first()
    if (Number(drafts?.n) >= MAX_DRAFTS) return fail(`You have ${MAX_DRAFTS} unpaid drafts. Delete one to start another.`)
    if (await env.DB.prepare(`SELECT 1 FROM events WHERE slug = ? LIMIT 1`).bind(slug).first()) {
      return fail(`${slug}.${env.APP_DOMAIN} is taken. Try another address.`, 409)
    }

    const now = new Date().toISOString()
    await env.DB.prepare(
      `INSERT INTO events (slug, title, event_date, max_shots, is_active, theme, settings_json, gallery_unlock_at,
         storage_until, status, tier_guests, created_at, updated_at)
       VALUES (?, ?, ?, 25, 1, ?, '{"guestSharing":true}', ?, ?, 'draft', ?, ?, ?)`,
    ).bind(slug, title, body.eventDate, body.theme, unlock, defaultStorageUntil(body.eventDate), Number(body.tierGuests), now, now).run()
    const created = await env.DB.prepare(`SELECT id FROM events WHERE slug = ? LIMIT 1`).bind(slug).first()
    await env.DB.prepare(`INSERT INTO event_members (event_id, account_id, role, created_at) VALUES (?, ?, 'owner', ?)`)
      .bind(created.id, account.id, now).run()
    return json({ ok: true, event: await eventView(env, await findMemberEvent(env, slug, account.id), account) }, 201)
  }

  const match = path.match(/^\/events\/([a-z0-9-]+)(\/[a-z-]+)?$/)
  if (!match) return fail('Not found.', 404)
  const event = await findMemberEvent(env, match[1], account.id)
  if (!event) return fail('That event isn’t on your account.', 404)
  const action = match[2] || ''
  const isOwner = event.role === 'owner'
  const isDraft = statusOf(event) === 'draft'

  if (!action && method === 'GET') return json({ ok: true, event: await eventView(env, event, account) })

  if (!action && method === 'PUT') {
    const body = await readBody(request)
    const values = {}
    if ('title' in body) {
      const title = String(body.title || '').trim()
      if (!title || title.length > 80) return fail('Give your event a name (up to 80 characters).')
      values.title = title
    }
    if ('eventDate' in body) {
      if (!validDate(body.eventDate)) return fail('Choose the date of your event.')
      values.event_date = body.eventDate
      // Storage follows the date for drafts; once live it was agreed at payment.
      if (isDraft) values.storage_until = defaultStorageUntil(body.eventDate)
    }
    if ('galleryUnlockAt' in body) {
      const v = isoOrNull(body.galleryUnlockAt)
      if (v === undefined) return fail('The gallery opening time isn’t a valid date.')
      values.gallery_unlock_at = v
    }
    if ('theme' in body && body.theme !== event.theme) {
      if (!THEMES.has(event.theme)) return fail('This event has a custom design, so its theme can’t change.')
      if (!THEMES.has(body.theme)) return fail('Choose a design.')
      values.theme = body.theme
    }
    if ('tierGuests' in body && Number(body.tierGuests) !== Number(event.tier_guests)) {
      if (!isDraft) return fail('Guest numbers are fixed once an event is live. Get in touch to add more.')
      if (!tierFor(body.tierGuests)) return fail('Choose how many guests you’re expecting.')
      values.tier_guests = Number(body.tierGuests)
    }
    if ('settings' in body) {
      if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) return fail('Those settings aren’t valid.')
      const current = parseSettings(event.settings_json)
      const next = { ...body.settings }
      for (const key of LOCKED_SETTINGS) {
        if (key in current) next[key] = current[key]
        else delete next[key]
      }
      const text = JSON.stringify(next)
      if (text.length > 20000) return fail('Those settings are too large.')
      values.settings_json = text
    }
    const columns = Object.keys(values)
    if (columns.length) {
      const draftOnly = columns.includes('tier_guests') ||
        columns.includes('storage_until')

      const result = await env.DB.prepare(
        `UPDATE events
         SET ${columns.map((c) => `${c} = ?`).join(', ')},
             updated_at = ?
         WHERE id = ?
         ${draftOnly ? "AND status = 'draft'" : ""}`
      ).bind(
        ...columns.map((c) => values[c]),
        new Date().toISOString(),
        event.id
      ).run()

      if (!result.meta?.changes) {
        return fail(
          'Your event has changed. Refresh the page before editing again.',
          409
        )
      }
    }
    return json({ ok: true, event: await eventView(env, await findMemberEvent(env, event.slug, account.id), account) })
  }

  if (action === '/photo' && method === 'POST') {
    const name = String(url.searchParams.get('name') || '')
    if (!/^[a-z0-9][a-z0-9._-]{0,80}\.(jpg|jpeg|png|webp)$/i.test(name)) return fail('Invalid file name.')
    const type = (request.headers.get('Content-Type') || '').split(';')[0]
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return fail('Upload a JPEG, PNG or WebP photo.')
    const bytes = await request.arrayBuffer()
    if (!bytes.byteLength) return fail('That file is empty.')
    if (bytes.byteLength > MAX_PHOTO_BYTES) return fail('That photo is over 8 MB.')
    await env.PHOTOS.put(`events/${event.id}/theme/${name}`, bytes, { httpMetadata: { contentType: type } })
    return json({ ok: true, name })
  }

  // Lets the owner try the test camera again from a full roll.
  if (action === '/reset-preview' && method === 'POST') {
    if (!isDraft) return fail('Test photos are only for events that aren’t live yet.')
    await env.DB.prepare(
      `DELETE FROM sessions WHERE event_id = ?
       AND EXISTS (
         SELECT 1 FROM events
         WHERE id = ? AND status = 'draft'
       )`,
    ).bind(event.id, event.id).run()
    return json({ ok: true })
  }

  if ((action === '/promo-check' || action === '/promo-redeem') && method === 'POST') {
    if (!isOwner) return fail('Only the event owner can use a code.', 403)
    if (!isDraft) return fail('This event is already live.', 409)
    const body=await readBody(request)
    try {
      if (action === '/promo-check') return json({ok:true, promotion:await validatePromotion(env,account,event,body)})
      await redeemPromotion(env,account,event,body)
    } catch (err) { return fail(err.message, 409) }
    return json({ok:true,event:await eventView(env,await findMemberEvent(env,event.slug,account.id),account)})
  }

  if (action === '/staff-redeem' && method === 'POST') {
    if (!isOwner || !isDraft) return fail('Only the draft owner can activate this event.',403)
    if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')) return fail('JSON required.',415)
    const origin=request.headers.get('Origin')
    if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin.',403)
    try { await redeemStaff(env,account,event,await readBody(request)) } catch(err) { return fail('Staff benefit unavailable. Check your allowance, guest package and outstanding checkout.',409) }
    return json({ok:true,event:await eventView(env,await findMemberEvent(env,event.slug,account.id),account)})
  }
  if (action === '/go-live' && method === 'POST') {
    if (!isOwner) return fail('Only the event’s owner can put it live.', 403)
    if (!isDraft) return fail('This event is already live.')
    const state = await passState(env, account)
    if (state.syncing) return fail('Your paid pass is being synchronised. Please contact us before paying again.', 409)
    const q = await accountQuote(env, event.tier_guests, account)
    if (!q) return fail('Choose how many guests you’re expecting first.')
    if (!q.includedInPass) return fail('This event needs paying for first.', 402, { needsPayment: true, payPence: q.payPence })
    const pendingCheckout = await env.DB.prepare(
      `SELECT attempt_id FROM checkout_sessions
       WHERE event_id = ? LIMIT 1`
    ).bind(event.id).first()

    if (pendingCheckout) {
      try {
        await cancelEventCheckout(env, account, event)
      } catch (err) {
        return fail(
          'We could not safely close your previous checkout. ' +
          'Please do not pay again. ' + err.message,
          409
        )
      }
    }

    const remainingCheckout = await env.DB.prepare(
      `SELECT attempt_id FROM checkout_sessions
       WHERE event_id = ? LIMIT 1`
    ).bind(event.id).first()

    if (remainingCheckout) {
      return fail(
        'Your previous checkout is still being processed.',
        409
      )
    }

    try {
      const activated = await makeLive(
        env, event.id, 'pass', null, account.id
      )

      if (!activated) {
        return fail(
          'Your event has changed. Please refresh the page.',
          409
        )
      }
    } catch {
      return fail(
        'Your event could not safely be activated. Please refresh and try again.',
        409
      )
    }
    return json({ ok: true, event: await eventView(env, await findMemberEvent(env, event.slug, account.id), account) })
  }

  if (action === '/cancel-checkout' && method === 'POST') {
    if (!isOwner) return fail('Only the event owner can cancel checkout.', 403)
    if (!isDraft) return fail('This event is already live.')

    try {
      await cancelEventCheckout(env, account, event)
      return json({
        ok: true,
        event: await eventView(
          env,
          await findMemberEvent(env, event.slug, account.id),
          account
        )
      })
    } catch (err) {
      return fail(err.message, 409)
    }
  }

  if (action === '/checkout' && method === 'POST') {
    if (!isOwner) return fail('Only the event’s owner can pay for it.', 403)
    if (!isDraft) return fail('This event is already live.')
    const state = await passState(env, account)
    if (state.syncing) return fail('Your paid pass is being synchronised. Please contact us before paying again.', 409)
    const q = await accountQuote(env, event.tier_guests, account)
    if (!q) return fail('Choose how many guests you’re expecting first.')
    if (q.includedInPass) return fail('This one’s included in your yearly pass, so there’s nothing to pay.')
    if (!paymentsOn(env)) return fail(PAYMENTS_OFF, 503, { paymentsOff: true })
    try {
      return json({ ok: true, url: await eventCheckout(env, account, event, q) })
    } catch (err) {
      return fail(err.message, 502)
    }
  }

  if (!action && method === 'DELETE') {
    if (!isOwner) return fail('Only the event’s owner can delete it.', 403)
    if (!isDraft) return fail('Live events can’t be deleted here. Get in touch if you need this one removed.')

    const pendingCheckout = await env.DB.prepare(
      `SELECT attempt_id FROM checkout_sessions
       WHERE event_id = ? LIMIT 1`
    ).bind(event.id).first()

    if (pendingCheckout) {
      return fail(
        'This event has an outstanding checkout. Cancel the checkout before deleting your event.',
        409
      )
    }
    const deletable = `EXISTS (
      SELECT 1 FROM events
      WHERE id = ?
        AND status = 'draft'
        AND NOT EXISTS (
          SELECT 1 FROM checkout_sessions
          WHERE event_id = events.id
        )
    )`

    const tables = [
      'photos',
      'sessions',
      'admin_sessions',
      'admin_invites',
      'admin_users',
      'gallery_shares',
      'export_jobs',
      'event_members',
      'event_domains',
    ]

    const results = await env.DB.batch([
      ...tables.map(table =>
        env.DB.prepare(
          `DELETE FROM ${table}
           WHERE event_id = ? AND ${deletable}`
        ).bind(event.id, event.id)
      ),
      env.DB.prepare(
        `DELETE FROM events
         WHERE id = ? AND ${deletable}`
      ).bind(event.id, event.id),
    ])

    if (!results[results.length - 1]?.meta?.changes) {
      return fail(
        'This event can no longer be safely deleted.',
        409
      )
    }

    await deleteR2Prefix(env.PHOTOS, `events/${event.id}/`)
    return json({ ok: true })
  }

  return fail('Not found.', 404)
}
