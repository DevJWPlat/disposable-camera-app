// Customer accounts at app.<APP_DOMAIN> (step 6).
//
// Sign-in is by emailed link only, no passwords:
//   1. POST /api/account/login {email, next?}  always answers ok, so it never
//      reveals whether an address has an account. Rate limited per address
//      and per IP.
//   2. The email links to https://app.<domain>/auth?token=...  That page
//      POSTs the token to /api/account/verify. Email link scanners only GET
//      pages, so they can't use up the link.
//   3. Verify starts a 30-day session in the odc_account cookie, set on the
//      whole domain so the same sign-in opens each event's organiser
//      dashboard too (see accountForEvent).

import { handleCustomer } from './customer.js'

const LOGIN_TTL_MINUTES = 20
const SESSION_DAYS = 30
const MAX_LINKS_PER_EMAIL_PER_HOUR = 5
const MAX_LINKS_PER_IP_PER_HOUR = 20
export const ACCOUNT_COOKIE = 'odc_account'

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  })
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const index = part.indexOf('=')
    if (index > -1 && part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()) } catch { return '' }
    }
  }
  return ''
}

async function readBody(request) {
  try { return await request.json() } catch { return {} }
}

function appDomain(env) {
  return String(env.APP_DOMAIN || '').trim().toLowerCase()
}

function isLocal(hostname) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
}

export function normaliseEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  if (email.length > 254) return ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : ''
}

// Where to go after signing in: a path on the app, or a page on one of the
// event sites. Anything else is dropped, so the link can't send people away.
export function safeNext(value, env) {
  const next = String(value || '').trim()
  if (!next || next.length > 300 || /[\x00-\x20\x7f\\]/.test(next)) return ''
  try {
    if (next.startsWith('/')) {
      if (next.startsWith('//') || /^\/(?:%2f|%5c)/i.test(next)) return ''
      const base = 'https://redirect.invalid'
      const url = new URL(next, base)
      if (url.origin !== base || url.pathname.startsWith('//') || /^\/(?:%2f|%5c)/i.test(url.pathname)) return ''
      return url.pathname + url.search + url.hash
    }
    const url = new URL(next)
    const domain = appDomain(env)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && domain && url.hostname.endsWith(`.${domain}`) && url.href.length <= 300) return url.href
  } catch {
    return ''
  }
  return ''
}

function cookieDomain(request, env) {
  const host = new URL(request.url).hostname
  const domain = appDomain(env)
  if (isLocal(host) || !domain || !(host === domain || host.endsWith(`.${domain}`))) return ''
  return `; Domain=.${domain}`
}

function sessionCookie(request, env, token) {
  return `${ACCOUNT_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${cookieDomain(request, env)}`
}

export function clearAccountCookie(request, env) {
  return `${ACCOUNT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0${cookieDomain(request, env)}`
}

// Requests that change anything must come from the app's own pages.
function sameOrigin(request) {
  const origin = request.headers.get('Origin')
  if (!origin) return true
  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

export function loginEmail(link) {
  const text = [
    'Hi,',
    '',
    'Here’s your link to sign in to Online Disposable Camera:',
    link,
    '',
    `It works once and expires in ${LOGIN_TTL_MINUTES} minutes.`,
    'If you didn’t ask for it, you can ignore this email.',
    '',
    'Jonny',
    'Online Disposable Camera',
  ].join('\n')
  const safe = escapeHtml(link)
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5ef;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#101010">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:24px;padding:36px 32px" cellspacing="0" cellpadding="0"><tr><td>
<p style="margin:0 0 6px;color:#7437ff;font-size:11px;font-weight:700;letter-spacing:3px">ONLINE DISPOSABLE CAMERA</p>
<h1 style="margin:0 0 16px;font-size:28px;line-height:1.1;letter-spacing:-0.5px">Your sign-in link</h1>
<p style="margin:0 0 24px;color:#68645f;font-size:15px;line-height:1.6">Tap the button to sign in. It works once and expires in&nbsp;${LOGIN_TTL_MINUTES}&nbsp;minutes.</p>
<p style="margin:0 0 28px"><a href="${safe}" style="display:inline-block;background:#7437ff;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:16px 28px;border-radius:999px">Sign in</a></p>
<p style="margin:0 0 6px;color:#68645f;font-size:13px;line-height:1.6">Or copy this into your browser:</p>
<p style="margin:0 0 24px;font-size:12px;line-height:1.5;word-break:break-all"><a href="${safe}" style="color:#7437ff">${safe}</a></p>
<p style="margin:0;color:#9a958e;font-size:12px;line-height:1.6">If you didn’t ask for this, you can ignore this&nbsp;email.</p>
</td></tr></table></td></tr></table></body></html>`
  return { subject: 'Your sign-in link', text, html }
}

async function sendLoginEmail(env, to, link) {
  const message = loginEmail(link)
  if (!env.RESEND_API_KEY) {
    console.log(`[account] no RESEND_API_KEY, sign-in link for ${to}: ${link}`)
    return false
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.NOTIFY_FROM || 'Online Disposable Camera <hello@onlinedisposablecamera.co.uk>',
      to: [to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
  })
  if (!response.ok) console.log(`[account] email failed (${response.status}): ${await response.text()}`)
  return response.ok
}

// The signed-in account for this request, or null.
export async function currentAccount(request, env) {
  const token = readCookie(request, ACCOUNT_COOKIE)
  if (!token) return null
  const now = new Date().toISOString()
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, a.id, a.email, a.name, a.pass_until, a.pass_renews
     FROM account_sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
     LIMIT 1`,
  ).bind(await sha256(token), now).first()
  if (!row) return null
  await env.DB.prepare(`UPDATE account_sessions SET last_used_at = ? WHERE id = ?`).bind(now, row.session_id).run()
  return { id: row.id, email: row.email, name: row.name || '', passUntil: row.pass_until || null, passRenews: row.pass_renews == null ? null : Number(row.pass_renews), sessionId: row.session_id }
}

// Used by the event sites: is this account an owner or organiser of the event?
export async function accountForEvent(request, env, event) {
  if (!event) return null
  const account = await currentAccount(request, env)
  if (!account) return null
  const member = await env.DB.prepare(
    `SELECT role FROM event_members WHERE event_id = ? AND account_id = ? LIMIT 1`,
  ).bind(event.id, account.id).first()
  return member ? { ...account, role: member.role } : null
}

export async function revokeAccountSession(request, env) {
  const token = readCookie(request, ACCOUNT_COOKIE)
  if (!token) return
  await env.DB.prepare(`UPDATE account_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`)
    .bind(new Date().toISOString(), await sha256(token)).run()
}

export async function handleAccount(request, env, url) {
  const path = url.pathname.slice('/api/account'.length) || '/'
  const method = request.method

  if (method !== 'GET' && !sameOrigin(request)) return json({ ok: false, error: 'Not allowed' }, 403)

  if (path === '/login' && method === 'POST') {
    const body = await readBody(request)
    const email = normaliseEmail(body.email)
    if (!email) return json({ ok: false, error: 'Please enter a valid email address.' }, 400)

    const now = new Date()
    const hourAgo = new Date(now.getTime() - 3600_000).toISOString()
    const ipHash = await sha256(`ip:${request.headers.get('CF-Connecting-IP') || 'unknown'}`)

    const counts = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM login_tokens WHERE email = ? AND created_at > ?) AS by_email,
              (SELECT COUNT(*) FROM login_tokens WHERE ip_hash = ? AND created_at > ?) AS by_ip`,
    ).bind(email, hourAgo, ipHash, hourAgo).first()

    // Same answer either way, so the form can't be used to probe addresses.
    const answer = json({ ok: true, email })
    if (Number(counts?.by_email) >= MAX_LINKS_PER_EMAIL_PER_HOUR || Number(counts?.by_ip) >= MAX_LINKS_PER_IP_PER_HOUR) {
      console.log(`[account] sign-in link rate limited for ${email}`)
      return answer
    }

    const token = randomToken()
    await env.DB.prepare(
      `INSERT INTO login_tokens (id, email, token_hash, ip_hash, next_url, created_at, expires_at, used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(
      crypto.randomUUID(), email, await sha256(token), ipHash, safeNext(body.next, env) || null,
      now.toISOString(), new Date(now.getTime() + LOGIN_TTL_MINUTES * 60_000).toISOString(),
    ).run()

    const link = `${url.origin}/auth?token=${encodeURIComponent(token)}`
    await sendLoginEmail(env, email, link)

    // Tidy up links older than a day.
    await env.DB.prepare(`DELETE FROM login_tokens WHERE created_at < ?`)
      .bind(new Date(now.getTime() - 86400_000).toISOString()).run()
    return answer
  }

  if (path === '/verify' && method === 'POST') {
    const body = await readBody(request)
    const token = String(body.token || '')
    if (!token || token.length > 100) return json({ ok: false, error: 'This sign-in link isn’t valid.' }, 400)

    const now = new Date()
    const nowIso = now.toISOString()
    const tokenHash = await sha256(token)
    const row = await env.DB.prepare(`SELECT id, email, next_url, expires_at, used_at FROM login_tokens WHERE token_hash = ? LIMIT 1`)
      .bind(tokenHash).first()
    if (!row) return json({ ok: false, error: 'This sign-in link isn’t valid.' }, 400)
    if (row.used_at) return json({ ok: false, error: 'This sign-in link has already been used.' }, 400)
    if (row.expires_at <= nowIso) return json({ ok: false, error: 'This sign-in link has expired.' }, 400)

    // Mark it used first; only one request can win.
    const claim = await env.DB.prepare(`UPDATE login_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`).bind(nowIso, row.id).run()
    if (!claim?.meta?.changes) return json({ ok: false, error: 'This sign-in link has already been used.' }, 400)

    let account = await env.DB.prepare(`SELECT id, email, name FROM accounts WHERE email = ? LIMIT 1`).bind(row.email).first()
    const isNew = !account
    if (!account) {
      account = { id: crypto.randomUUID(), email: row.email, name: null }
      await env.DB.prepare(`INSERT INTO accounts (id, email, name, created_at, last_login_at) VALUES (?, ?, NULL, ?, ?)`)
        .bind(account.id, account.email, nowIso, nowIso).run()
    } else {
      await env.DB.prepare(`UPDATE accounts SET last_login_at = ? WHERE id = ?`).bind(nowIso, account.id).run()
    }

    // Anyone already set up as an organiser with this email sees that event too.
    await env.DB.prepare(
      `INSERT OR IGNORE INTO event_members (event_id, account_id, role, created_at)
       SELECT DISTINCT event_id, ?, 'organiser', ? FROM admin_users
       WHERE lower(email) = ? AND status = 'active'`,
    ).bind(account.id, nowIso, account.email).run()

    const sessionToken = randomToken()
    await env.DB.prepare(
      `INSERT INTO account_sessions (id, account_id, token_hash, created_at, expires_at, last_used_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(
      crypto.randomUUID(), account.id, await sha256(sessionToken), nowIso,
      new Date(now.getTime() + SESSION_DAYS * 86400_000).toISOString(), nowIso,
    ).run()

    return json(
      { ok: true, account: { email: account.email, name: account.name || '' }, isNew, next: safeNext(row.next_url, env) },
      200,
      { 'Set-Cookie': sessionCookie(request, env, sessionToken) },
    )
  }

  if (path === '/logout' && method === 'POST') {
    await revokeAccountSession(request, env)
    return json({ ok: true }, 200, { 'Set-Cookie': clearAccountCookie(request, env) })
  }

  const account = await currentAccount(request, env)
  if (!account) return json({ ok: false, error: 'Please sign in.' }, 401)

  if (path === '/me' && method === 'GET') {
    return json({ ok: true, account: { email: account.email, name: account.name } })
  }

  if (path === '/profile' && method === 'POST') {
    const body = await readBody(request)
    const name = String(body.name || '').trim().slice(0, 80)
    await env.DB.prepare(`UPDATE accounts SET name = ? WHERE id = ?`).bind(name || null, account.id).run()
    return json({ ok: true, account: { email: account.email, name } })
  }

  return handleCustomer(request, env, url, account, path)
}
