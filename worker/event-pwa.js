// Standard guest cameras only. The account app, builder and bespoke cameras
// keep their existing behaviour. No session data or photographs are cached.
const THEMES = {
  'classic-editorial': '#f7f5ef',
  'soft-film': '#f1e8da',
  'after-dark': '#050505',
}

export const supportsEventPwa = event =>
  Boolean(event && ['live', 'draft'].includes(event.status) && Object.hasOwn(THEMES, event.theme))

export const EVENT_MANIFEST_PATH = '/api/event/manifest.webmanifest'
export const EVENT_PWA_HEAD = `<link rel="manifest" href="${EVENT_MANIFEST_PATH}" crossorigin="use-credentials" data-odc-event><link rel="apple-touch-icon" href="/odc-pwa/camera-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default">`

export function eventManifest(event, { local = false, settings = {} } = {}) {
  if (!supportsEventPwa(event)) return null
  const name = String(event.title || 'Online Disposable Camera').trim() || 'Online Disposable Camera'
  const chars = Array.from(name)
  const short = chars.length > 20 ? chars.slice(0, 19).join('') + '…' : name
  const paper = settings?.colours?.paper
  const background = event.theme !== 'after-dark' && typeof paper === 'string'
    && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(paper) ? paper : THEMES[event.theme]
  const slug = encodeURIComponent(event.slug)
  return {
    // Each live event gets its own origin. Local development shares an origin,
    // so distinguish installs by event and select the correct cookie at launch.
    id: local ? `/?odc-event=${slug}` : '/',
    name,
    short_name: short,
    description: 'Capture your event memories with Online Disposable Camera.',
    start_url: local ? `/__dev/event/${slug}` : '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: THEMES[event.theme],
    background_color: background,
    prefer_related_applications: false,
    icons: [
      { src: '/odc-pwa/camera-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/odc-pwa/camera-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  }
}
