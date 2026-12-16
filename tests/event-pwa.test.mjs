import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import { eventManifest, EVENT_MANIFEST_PATH } from '../worker/event-pwa.js'

const event = { id: 1, slug: 'wedding', title: 'J & E', theme: 'soft-film', status: 'live', settings_json: '{"colours":{"paper":"#f1e8da"}}' }
const host = 'wedding.onlinedisposablecamera.co.uk'
const page = '<html><head><title>ODC</title></head><body></body></html>'
function envFor(row, overrides = {}) {
  return {
    APP_DOMAIN: 'onlinedisposablecamera.co.uk',
    DB: { prepare: () => ({ bind: () => ({ first: async () => row }) }) },
    ASSETS: { fetch: async () => new Response(page, { headers: { 'Content-Type': 'text/html' } }) },
    ...overrides,
  }
}
function req(path, hostname = host) {
  return new Request('https://' + hostname + path)
}

test('manifest: event identity, icons and standalone mode, no orientation lock', () => {
  const m = eventManifest(event)
  assert.equal(m.name, 'J & E')
  assert.equal(m.start_url, '/')
  assert.equal(m.id, '/')
  assert.equal(m.display, 'standalone')
  assert.equal(m.orientation, 'any')
  assert.deepEqual(m.icons.map(x => x.sizes), ['192x192', '512x512'])
  assert.equal(eventManifest(event, { local: true }).start_url, '/__dev/event/wedding')
  assert.equal(eventManifest({ ...event, theme: 'custom' }), null)
  assert.equal(eventManifest({ ...event, status: 'closed' }), null)
})
test('live guest page links manifest, serves JSON and never caches it', async () => {
  const env = envFor(event)
  const landing = await worker.fetch(req('/'), env)
  assert.match(await landing.text(), /rel="manifest"/)
  const manifest = await worker.fetch(req(EVENT_MANIFEST_PATH), env)
  assert.equal(manifest.status, 200)
  assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/)
  assert.equal(manifest.headers.get('cache-control'), 'no-store')
  assert.equal((await manifest.json()).name, event.title)
})
test('account, organiser and preview URLs do not promote installation', async () => {
  const env = envFor(event)
  for (const request of [req('/admin'), req('/?preview=1'), req('/', 'app.onlinedisposablecamera.co.uk')]) {
    const result = await worker.fetch(request, env)
    assert.doesNotMatch(await result.text(), /rel="manifest"/)
  }
})
test('draft without authorised session cannot request install metadata', async () => {
  const env = envFor({ ...event, status: 'draft' })
  const landing = await worker.fetch(req('/'), env)
  assert.doesNotMatch(await landing.text(), /rel="manifest"/)
  const manifest = await worker.fetch(req(EVENT_MANIFEST_PATH), env)
  assert.equal(manifest.status, 403)
})
test('local draft owner can install with stable event-specific launch URL', async () => {
  const draft = { ...event, status: 'draft' }
  const env = envFor(draft, {
    ALLOW_DEV_EVENT: 'true',
    DB: { prepare: sql => ({
      bind: () => ({
        first: async () => {
          if (sql.includes('FROM account_sessions')) return { id: 'owner', session_id: 's', email: 'test@example.invalid' }
          if (sql.includes('FROM event_members')) return { role: 'owner' }
          return draft
        },
        run: async () => ({ success: true }),
      }),
    }) },
  })
  const request = path => new Request('http://127.0.0.1:8790' + path, { headers: { Cookie: 'odc_account=mock-token; odc_dev_event=wedding' } })
  const landing = await worker.fetch(request('/'), env)
  assert.match(await landing.text(), /rel="manifest"/)
  const response = await worker.fetch(request(EVENT_MANIFEST_PATH), env)
  assert.equal(response.status, 200)
  const manifest = await response.json()
  assert.equal(manifest.id, '/?odc-event=wedding')
  assert.equal(manifest.start_url, '/__dev/event/wedding')
})
