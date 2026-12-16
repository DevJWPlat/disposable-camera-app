import { ref, shallowRef } from 'vue'

// Track the browser event from application boot, before a guest opens the camera.
export const installEvent = shallowRef(null)
export const installed = ref(false)
let initialized = false

export function startInstallTracking() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  const standalone = window.matchMedia('(display-mode: standalone)')
  const fullscreen = window.matchMedia('(display-mode: fullscreen)')
  const refresh = () => {
    installed.value = standalone.matches || fullscreen.matches || navigator.standalone === true
  }
  for (const query of [standalone, fullscreen]) {
    if (query.addEventListener) query.addEventListener('change', refresh)
    else query.addListener?.(refresh)
  }
  refresh()
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    installEvent.value = event
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    installEvent.value = null
  })
}

export function isAppleMobile(nav = navigator) {
  return /iPad|iPhone|iPod/.test(nav.userAgent || '')
    || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
}

export async function requestInstall() {
  const event = installEvent.value
  if (!event) return 'unavailable'
  installEvent.value = null // Browser events can be used only once.
  try {
    await event.prompt()
    const choice = await event.userChoice
    return choice?.outcome || 'unavailable'
  } catch {
    return 'unavailable'
  }
}
