<script setup>
import { onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
// Bundle the fonts locally. Do not depend on an event's CDN/kit loading.
import '@fortawesome/fontawesome-free/css/fontawesome.min.css'
import '@fortawesome/fontawesome-free/css/solid.min.css'
import { useCameraRoll } from '@/composables/useCameraRoll.js'
import { installEvent, installed, requestInstall, isAppleMobile } from '@/composables/cameraInstall.js'

defineProps({
  theme: { type: String, required: true },
  title: { type: String, required: true },
  dateLabel: { type: String, default: '' },
  vars: { type: Object, default: () => ({}) },
  hint: { type: String, default: '' },
  savingTitle: { type: String, default: 'Saving photograph' },
  savingCopy: { type: String, default: '' },
})

const router = useRouter()
const {
  videoRef, backdropRef, canvasRef, remainingCounter, shotsRemaining, session,
  zoomRange, zoomValue, zoomInput, zoomBusy, zoomPresets, digitalZoom, requestZoom,
  loading, uploading, error, captureFlash, captureFlashDuration, flashEnabled,
  cameraStarting, cameraReady, cameraError, isFrontCamera, switchingCamera, freezeFrame,
  retryCamera, switchCamera, toggleFlash, takePicture,
} = useCameraRoll()

// Use the same contained sensor-proportional frame on phones, tablets and
// foldables. Only the decorative background covers the whole screen.
const viewfinderRef = ref(null)
const frameStyle = ref({})
const installTip = ref(null)
const installHelp = ref(false)
const installBusy = ref(false)
const appleMobile = isAppleMobile()
const mobileLandscape = window.matchMedia('(orientation: landscape) and (any-pointer: coarse)')
const INSTALL_TIP_KEY = 'odc-camera-landscape-install-tip-v1'
const hasManifest = Boolean(document.querySelector('link[rel="manifest"][data-odc-event]'))
let tipSeen = false
let disposed = false
try { tipSeen = localStorage.getItem(INSTALL_TIP_KEY) === '1' } catch {}

function dismissInstallTip() {
  if (installTip.value?.open) installTip.value.close()
}

async function maybeInstallTip() {
  const canShow = () => hasManifest && !disposed && !tipSeen && !installed.value && mobileLandscape.matches
    && cameraReady.value && !cameraStarting.value && !uploading.value && !zoomBusy.value
    && shotsRemaining.value > 0
  if (!canShow()) return
  await nextTick()
  if (!canShow() || !installTip.value?.isConnected || !installTip.value.showModal) return
  try {
    installTip.value.showModal()
    tipSeen = true
    try { localStorage.setItem(INSTALL_TIP_KEY, '1') } catch {}
  } catch { /* Installation is always optional. */ }
}

function orientationChanged() {
  if (!mobileLandscape.matches) dismissInstallTip()
  else maybeInstallTip()
}

async function installFromCamera() {
  if (installBusy.value) return
  if (!installEvent.value) {
    installHelp.value = true
    return
  }
  installBusy.value = true
  try {
    const outcome = await requestInstall()
    if (outcome === 'accepted' || outcome === 'dismissed') dismissInstallTip()
    else installHelp.value = true
  } finally { installBusy.value = false }
}

watch([cameraReady, cameraStarting, uploading, zoomBusy], maybeInstallTip, { flush: 'post' })
watch(installed, value => { if (value) dismissInstallTip() })

let observer
function updateFit() {
  const video = videoRef.value
  const box = viewfinderRef.value
  if (!video?.videoWidth || !video.videoHeight || !box?.clientWidth || !box.clientHeight) return
  const scale = Math.min(box.clientWidth / video.videoWidth, box.clientHeight / video.videoHeight)
  frameStyle.value = { width: `${video.videoWidth * scale}px`, height: `${video.videoHeight * scale}px` }
}
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && viewfinderRef.value) {
    observer = new ResizeObserver(updateFit)
    observer.observe(viewfinderRef.value)
  }
  window.addEventListener('resize', updateFit)
  if (mobileLandscape.addEventListener) mobileLandscape.addEventListener('change', orientationChanged)
  else mobileLandscape.addListener?.(orientationChanged)
  maybeInstallTip()
})
onBeforeUnmount(() => {
  disposed = true
  dismissInstallTip()
  if (mobileLandscape.removeEventListener) mobileLandscape.removeEventListener('change', orientationChanged)
  else mobileLandscape.removeListener?.(orientationChanged)
  observer?.disconnect()
  window.removeEventListener('resize', updateFit)
})
</script>

<template>
  <main class="event-camera" :class="theme" :style="vars" :aria-label="title + ' camera'">
    <video ref="backdropRef" class="event-camera__backdrop"
      :class="{ 'is-mirrored': isFrontCamera }" autoplay muted playsinline aria-hidden="true"></video>
    <img v-if="switchingCamera && freezeFrame" :src="freezeFrame" alt="" aria-hidden="true"
      class="event-camera__backdrop event-camera__freeze-backdrop">
    <header class="event-camera__header">
      <button type="button" class="event-camera__back" aria-label="Back to event"
        :disabled="uploading" @click="router.push({ name: 'landing' })">
        <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
      </button>
      <p class="event-camera__counter" aria-live="polite">
        <strong>{{ session ? remainingCounter : '—' }}</strong><span>left</span>
      </p>
    </header>

    <div ref="viewfinderRef" class="event-camera__viewfinder">
      <div class="event-camera__sharp" :style="frameStyle">
        <video ref="videoRef" class="event-camera__video"
          :style="{ transform: `scale(${isFrontCamera ? -digitalZoom : digitalZoom}, ${digitalZoom})` }"
          autoplay muted playsinline @loadedmetadata="updateFit" @resize="updateFit"></video>
      </div>
      <img v-if="switchingCamera && freezeFrame" :src="freezeFrame" alt="" aria-hidden="true"
        class="event-camera__freeze">
      <div v-if="loading || cameraStarting" class="event-camera__message"
        :class="{ 'is-switching': switchingCamera && freezeFrame }" role="status">
        <i class="fa-solid fa-spinner event-camera__spinner" aria-hidden="true"></i>
        <p>{{ switchingCamera ? 'Switching camera…' : 'Opening camera…' }}</p>
      </div>
      <div v-else-if="!cameraReady" class="event-camera__message">
        <i class="fa-solid fa-camera" aria-hidden="true"></i>
        <p role="alert">{{ cameraError || error || 'Camera is not ready.' }}</p>
        <button type="button" class="event-camera__retry" @click="retryCamera">Try again</button>
      </div>
      <div v-if="cameraReady" class="event-camera__zoom">
        <output aria-live="off">{{ Number(zoomValue.toFixed(2)) }}×</output>
        <div class="event-camera__presets" role="group" aria-label="Zoom presets">
          <button v-for="preset in zoomPresets" :key="preset" type="button"
            :aria-label="`Zoom ${preset} times`" :aria-pressed="Math.abs(zoomValue - preset) < .025"
            :disabled="uploading || cameraStarting" @click="requestZoom(preset)">{{ preset }}×</button>
        </div>
        <input type="range" aria-label="Camera zoom" :aria-valuetext="`${Number(zoomValue.toFixed(2))} times`"
          :min="zoomRange.min" :max="zoomRange.max" step="any" :value="zoomInput"
          :disabled="uploading || cameraStarting" @input="requestZoom($event.target.value)">
      </div>
      <div v-if="cameraReady && error" class="event-camera__error" role="alert">{{ error }}</div>
    </div>

    <footer class="event-camera__footer">
      <div class="event-camera__controls">
        <button type="button" class="event-camera__control" aria-label="Flash"
          :title="flashEnabled ? 'Flash on' : 'Flash off'" :class="{ 'is-flash-off': !flashEnabled }"
          :disabled="!cameraReady || uploading || zoomBusy" :aria-pressed="flashEnabled" @click="toggleFlash">
          <i class="fa-solid fa-bolt" aria-hidden="true"></i>

        </button>
        <button type="button" class="event-camera__shutter"
          :disabled="!cameraReady || loading || uploading || zoomBusy || shotsRemaining <= 0"
          :aria-label="uploading ? 'Saving photograph' : 'Take photograph'" @click="takePicture">
          <span><i v-if="uploading" class="fa-solid fa-spinner event-camera__spinner" aria-hidden="true"></i></span>
        </button>
        <button type="button" class="event-camera__control" aria-label="Switch camera"
          :disabled="!cameraReady || uploading || cameraStarting || zoomBusy" @click="switchCamera">
          <i class="fa-solid fa-camera-rotate" aria-hidden="true"></i>
        </button>
      </div>
      <p v-if="uploading" class="event-camera__hint event-camera__saving" role="status">
        {{ savingTitle }}<span v-if="savingCopy"> · {{ savingCopy }}</span>
      </p>
    </footer>
    <div v-if="captureFlash" class="event-camera__flash" :style="{ animationDuration: `${captureFlashDuration}ms` }" aria-hidden="true"></div>
    <canvas ref="canvasRef" hidden aria-hidden="true"></canvas>
    <dialog ref="installTip" class="event-camera__install" aria-labelledby="camera-install-title"
      @cancel.prevent="dismissInstallTip">
      <div class="event-camera__install-head">
        <i class="fa-solid fa-mobile-screen-button" aria-hidden="true"></i>
        <h2 id="camera-install-title">Enjoy the full camera experience</h2>
        <button type="button" class="event-camera__install-close" aria-label="Close" @click="dismissInstallTip">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
      <p>Add this camera to your home screen for a more immersive, full-screen experience. No App Store download required.</p>
      <p v-if="installHelp" class="event-camera__install-help" role="status">
        {{ appleMobile
          ? 'In Safari, tap Share, then Add to Home Screen. If offered, enable Open as Web App.'
          : 'Open your browser menu and choose Install app or Add to Home screen, if available.' }}
        You may need to return to portrait first.
      </p>
      <div class="event-camera__install-actions">
        <button type="button" class="event-camera__install-primary" :disabled="installBusy"
          @click="installFromCamera">Add to home screen</button>
        <button type="button" class="event-camera__install-secondary"
          @click="dismissInstallTip">Continue in browser</button>
      </div>
    </dialog>
  </main>
</template>

<style scoped>
/* Theme adapters provide the existing CSS variables. Keep this UI independent
   of the landing/finished layouts, and keep the video mounted throughout. */
.event-camera {
  --camera-bg: #101010;
  --camera-panel: #181818;
  --camera-text: #fff;
  --camera-ink: #fff;
  --camera-accent: #fff;
  --camera-shutter: #fff;
  --camera-border: #ffffff70;
  --camera-control: #222;
  --camera-zoom-active: #fff;
  --camera-zoom-text: #111;
  --camera-title-font: system-ui, sans-serif;
  --camera-title-style: normal;
  --camera-title-weight: 600;
  --camera-title-case: none;
  --camera-font: system-ui, sans-serif;
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  display: grid;
  grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr);
  overflow: hidden;
  align-items: stretch;
  margin: 0;
  isolation: isolate;
  background: var(--camera-bg);
  color: var(--camera-text);
  font-family: var(--camera-font);
  text-align: center;
  padding: 0;
}
.event-camera.ce {
  --camera-bg: #161514;
  --camera-panel: var(--ce-paper);
  --camera-text: var(--ce-ink);
  --camera-ink: var(--ce-ink);
  --camera-accent: var(--ce-ink);
  --camera-shutter: var(--ce-ink);
  --camera-border: color-mix(in srgb, var(--ce-ink) 45%, transparent);
  --camera-control: var(--ce-paper);
  --camera-zoom-active: var(--ce-paper);
  --camera-zoom-text: var(--ce-ink);
  --camera-title-font: var(--ce-serif);
  --camera-title-weight: 400;
  --camera-font: var(--ce-sans);
}
.event-camera.sf {
  --camera-bg: #28211c;
  --camera-panel: var(--sf-paper);
  --camera-text: var(--sf-ink);
  --camera-ink: var(--sf-ink);
  --camera-accent: var(--sf-accent);
  --camera-shutter: var(--sf-accent);
  --camera-border: color-mix(in srgb, var(--sf-ink) 48%, transparent);
  --camera-control: var(--sf-paper);
  --camera-zoom-active: var(--sf-accent);
  --camera-zoom-text: #fff;
  --camera-title-font: var(--sf-serif);
  --camera-title-style: italic;
  --camera-title-weight: 500;
  --camera-font: var(--sf-sans);
}
.event-camera.ad {
  --camera-bg: #050505;
  --camera-panel: #090909;
  --camera-accent: var(--ad-glow);
  --camera-zoom-active: var(--ad-glow);
  --camera-title-weight: 900;
  --camera-title-case: uppercase;
  --camera-font: var(--ad-sans);
  --camera-title-font: var(--ad-sans);
}
.event-camera.sf::after, .event-camera.ad::after { display: none; }
.event-camera__header, .event-camera__footer {
  position: relative;
  z-index: 2;
  background: var(--camera-panel);
  background: color-mix(in srgb, var(--camera-panel) 79%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  min-width: 0;
}
.event-camera__header {
  display: grid;
  grid-template-columns: 44px minmax(0,1fr) 44px;
  align-items: center;
  gap: 8px;
  padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 12px max(12px, env(safe-area-inset-left));
}
.event-camera__identity { min-width: 0; }
.event-camera__identity h1 {
  margin: 0;
  font-family: var(--camera-title-font);
  font-style: var(--camera-title-style);
  font-weight: var(--camera-title-weight);
  text-transform: var(--camera-title-case);
  font-size: clamp(18px, 5vw, 30px);
  line-height: 1.12;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.event-camera__identity p { margin: 4px 0 0; font-size: 10px; letter-spacing: .16em; }
.event-camera__viewfinder {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: grid;
  place-items: center;
  z-index: 1;
}
.event-camera__backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(24px) brightness(.55);
  transform: scale(1.12);
  pointer-events: none;
  z-index: -1;
}
.event-camera__backdrop.is-mirrored { transform: scale(-1.12, 1.12); }
.event-camera__freeze-backdrop { z-index: 0; }
.event-camera__freeze {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: blur(6px) brightness(.67);
  pointer-events: none;
}
.event-camera__message.is-switching {
  background: transparent;
  text-shadow: 0 2px 10px #000;
}

.event-camera__sharp {
  position: relative;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  box-shadow: 0 0 0 1px #ffffff22;
}
.event-camera__video { display: block; width: 100%; height: 100%; object-fit: contain; transform-origin: center; }
.event-camera__zoom {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: max-content;
  max-width: calc(100% - 16px);
  padding: 6px 8px;
  border-radius: 999px;
  border: 1px solid #ffffff30;
  background: #171717c9;
  color: #fff;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}
.event-camera__zoom output { font: 600 11px/1 var(--camera-font); font-variant-numeric: tabular-nums; min-width: 3.2em; }
.event-camera__presets { display: flex; gap: 3px; flex-shrink: 0; }
.event-camera__presets button {
  display: grid; place-items: center;
  width: 34px; height: 34px; border-radius: 50%;
  border: 1px solid #ffffff50; background: #2020209c; color: #fff;
  padding: 0; font: 600 11px/1 var(--camera-font);
}
.event-camera__presets button[aria-pressed="true"] {
  background: var(--camera-zoom-active); color: var(--camera-zoom-text); border-color: transparent;
}
.event-camera__zoom input { width: clamp(54px, 22vw, 140px); min-width: 40px; height: 32px; margin: 0; accent-color: var(--camera-zoom-active); touch-action: manipulation; }

.event-camera__footer {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 12px max(12px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
}
.event-camera__counter { display: flex; align-items: baseline; gap: 8px; margin: 0; }
.event-camera__counter strong {
  font: var(--camera-title-weight) 30px/1 var(--camera-title-font);
  font-variant-numeric: tabular-nums;
}
.event-camera__counter span, .event-camera__control small { font-size: 10px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; }
.event-camera__controls {
  display: grid;
  width: min(100%, 360px);
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  justify-items: center;
  gap: 20px;
}
.event-camera button { cursor: pointer; touch-action: manipulation; }
.event-camera button:disabled { opacity: .45; cursor: default; }
.event-camera button:focus-visible { outline: 2px solid var(--camera-accent); outline-offset: 4px; }
.event-camera__control, .event-camera__back {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 3px;
  width: 56px;
  height: 56px;
  padding: 0;
  border: 1px solid var(--camera-border);
  border-radius: 50%;
  background: var(--camera-control);
  background: color-mix(in srgb, var(--camera-control) 72%, transparent);
  color: var(--camera-ink);
  font-size: 20px;
}
.event-camera__back { width: 44px; height: 44px; font-size: 16px; }
/* A crossed bolt means off, a highlighted bolt means on. */
.event-camera__control { position: relative; font-size: 23px; }
.event-camera__control.is-flash-off::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 27px;
  height: 2px;
  background: currentColor;
  box-shadow: 0 1px 0 var(--camera-control);
  transform: translate(-50%, -50%) rotate(-48deg);
  pointer-events: none;
}
.event-camera__control[aria-pressed="true"] {
  background: var(--camera-zoom-active);
  color: var(--camera-zoom-text);
  border-color: var(--camera-accent);
  outline: 2px solid var(--camera-accent);
  outline-offset: 2px;
}
.event-camera__shutter {
  display: grid;
  place-items: center;
  width: 82px;
  height: 82px;
  padding: 6px;
  border: 2px solid var(--camera-accent);
  border-radius: 50%;
  background: transparent;
  transition: transform .12s ease;
}
.event-camera__shutter span {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--camera-shutter);
  color: var(--camera-panel);
  display: grid;
  place-items: center;
  font-size: 24px;
}
.event-camera.ad .event-camera__shutter { box-shadow: 0 0 18px color-mix(in srgb, var(--camera-accent) 45%, transparent); }
.event-camera.sf .event-camera__shutter span { color: #fff; }
.event-camera__shutter:not(:disabled):active { transform: scale(.94); }
.event-camera__hint { margin: 0; max-width: 340px; font-size: 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.event-camera.sf .event-camera__hint { font-family: var(--sf-serif); font-style: italic; }
.event-camera__message {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 12px;
  color: #fff;
  background: #171717;
  padding: 16px;
  overflow: auto;
}
.event-camera__message > i { font-size: 26px; }
.event-camera__message p { margin: 0; max-width: 300px; font-size: 14px; }
.event-camera__retry { border: 1px solid #fff; color: #111; background: #fff; border-radius: 30px; padding: 10px 18px; }
.event-camera__error { position: absolute; top: 10px; bottom: auto; z-index: 2; left: 10px; right: 10px; color: white; background: #642d2d; border-radius: 10px; padding: 10px; font-size: 13px; max-height: 90%; overflow: auto; overflow-wrap: anywhere; }
.event-camera__flash { position: absolute; inset: 0; z-index: 5; pointer-events: none; background: white; animation: event-camera-flash 760ms linear forwards; }
.event-camera__spinner { animation: event-camera-spin .8s linear infinite; }
@keyframes event-camera-spin { to { transform: rotate(360deg); } }
@keyframes event-camera-flash { 0%, 65% { opacity: 1; } 100% { opacity: 0; } }

.event-camera__install {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(calc(100% - 32px), 450px);
  max-height: calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 18px;
  border: 1px solid var(--camera-border);
  border-radius: 18px;
  background: var(--camera-panel);
  color: var(--camera-text);
  text-align: left;
  box-shadow: 0 12px 44px #0008;
}
.event-camera__install::backdrop { background: #0009; backdrop-filter: blur(5px); }
.event-camera__install-head { display: flex; align-items: center; gap: 10px; }
.event-camera__install-head > i { color: var(--camera-accent); font-size: 23px; }
.event-camera__install-head h2 { font: var(--camera-title-weight) 20px/1.2 var(--camera-title-font); margin: 0; flex: 1; }
.event-camera__install-close { flex: 0 0 40px; height: 40px; color: inherit; background: none; border: 0; }
.event-camera__install p { margin: 10px 0; font-size: 13px; line-height: 1.45; }
.event-camera__install-help { border: 1px solid var(--camera-border); border-radius: 8px; padding: 8px; }
.event-camera__install-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.event-camera__install-actions button { flex: 1 1 auto; min-height: 44px; border-radius: 999px; padding: 9px 12px; font-size: 12px; font-weight: 600; }
.event-camera__install-primary { background: var(--camera-accent); color: var(--camera-panel); border: 1px solid var(--camera-accent); }
.event-camera.sf .event-camera__install-primary { color: white; }
.event-camera__install-secondary { background: transparent; color: inherit; border: 1px solid var(--camera-border); }

@media (orientation: landscape) {
  .event-camera {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) clamp(100px, 20vw, 148px);
  }
  .event-camera__header { grid-column: 1; padding-right: 8px; padding-bottom: 6px; }
  .event-camera__identity h1 { font-size: clamp(16px, 3.8vh, 24px); }
  .event-camera__viewfinder { grid-column: 1; grid-row: 2; margin-left: env(safe-area-inset-left); margin-bottom: env(safe-area-inset-bottom); }
  .event-camera__footer {
    grid-column: 2;
    grid-row: 1 / 3;
    align-content: center;
    padding: max(5px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(5px, env(safe-area-inset-bottom)) 8px;
    gap: clamp(4px, 2vh, 12px);
  }
  .event-camera__counter { flex-direction: column; align-items: center; gap: 2px; }
  .event-camera__counter strong { font-size: 24px; }
  .event-camera__controls { grid-template-columns: 1fr; gap: clamp(4px, 1.5vh, 10px); }
  .event-camera__control { width: 44px; height: 44px; font-size: 20px; }
  .event-camera__control small { font-size: 8px; }
  .event-camera__shutter { width: clamp(54px, 19vh, 76px); height: clamp(54px, 19vh, 76px); padding: 4px; }
  .event-camera__zoom input { width: clamp(50px, 18vw, 140px); }
  .event-camera__hint { display: none; }
  .event-camera__saving { display: block; font-size: 10px; }
}
@media (max-width: 350px) {
  .event-camera__zoom { flex-wrap: wrap; gap: 3px; }
  .event-camera__zoom input { width: 100%; }
}
@media (orientation: portrait) and (max-height: 480px) {
  .event-camera__hint:not(.event-camera__saving) { display: none; }
  .event-camera__footer { gap: 5px; padding-top: 6px; }
  .event-camera__shutter { width: 68px; height: 68px; }
}
@media (prefers-reduced-motion: reduce) {
  .event-camera__spinner { animation: none; }
  .event-camera__shutter { transition: none; }
  .event-camera__flash { animation: none; }
}

/* Immersive camera layout v1 */
.event-camera { display: block; }
.event-camera__viewfinder { position: absolute; inset: 0; margin: 0; }
.event-camera__header, .event-camera__footer {
  position: absolute; left: 0; right: 0; background: none;
  backdrop-filter: none; -webkit-backdrop-filter: none; pointer-events: none;
}
.event-camera__header {
  top: 0; display: flex; justify-content: space-between; align-items: center;
  padding: max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 22px max(16px, env(safe-area-inset-left));
  background: linear-gradient(#0009, transparent);
}
.event-camera__header button, .event-camera__footer button { pointer-events: auto; }
.event-camera__counter {
  flex-direction: row; align-items: baseline; gap: 7px; padding: 10px 14px;
  border-radius: 14px; background: var(--camera-zoom-active); color: var(--camera-zoom-text);
  box-shadow: 0 2px 12px #0003;
}
.event-camera__counter strong { font-size: 30px; }
.event-camera__back, .event-camera__control { background: var(--camera-control); box-shadow: 0 2px 12px #0005; }
.event-camera__footer {
  bottom: 0; display: grid; justify-items: center; gap: 5px;
  padding: 30px max(16px, env(safe-area-inset-right)) max(24px, calc(env(safe-area-inset-bottom) + 12px)) max(16px, env(safe-area-inset-left));
  background: linear-gradient(transparent, #0009);
}
.event-camera__controls { grid-template-columns: 1fr auto 1fr; gap: 20px; }
.event-camera__shutter { background: #0005; border-color: var(--camera-accent); box-shadow: 0 0 0 1px #fff9, 0 2px 12px #0005; }
.event-camera__saving { display: block; color: white; background: #000b; border-radius: 12px; padding: 5px 10px; }
.event-camera__zoom {
  left: max(8px, env(safe-area-inset-left)); top: 48%; bottom: auto;
  transform: translateY(-50%); flex-direction: column; flex-wrap: nowrap;
  width: 46px; max-width: none; gap: 5px; padding: 8px 3px;
}
.event-camera__presets { flex-direction: column; }
.event-camera__zoom input {
  writing-mode: vertical-lr; direction: rtl; width: 30px; min-width: 0;
  height: clamp(40px, 17dvh, 140px); touch-action: none;
}
.event-camera__error { top: max(80px, calc(env(safe-area-inset-top) + 66px)); max-height: 45%; }
@media (orientation: portrait) and (max-height: 550px) {
  .event-camera__zoom { top: 46%; gap: 2px; padding: 4px 2px; }
  .event-camera__zoom input { height: 40px; }
  .event-camera__footer { padding-top: 12px; padding-bottom: max(8px, env(safe-area-inset-bottom)); }
}
@media (orientation: landscape) {
  .event-camera__footer { top: 72px; left: auto; bottom: 0; width: 100px; padding: 4px max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) 4px; align-content: center; background: none; }
  .event-camera__controls { grid-template-columns: 1fr; gap: 5px; }
  .event-camera__zoom { top: 50%; left: 50%; bottom: auto; transform: translate(-50%, -50%); }
  .event-camera__zoom { top: auto; bottom: max(8px, env(safe-area-inset-bottom)); transform: translateX(-50%); flex-direction: row; width: max-content; max-width: calc(100% - 220px); }
  .event-camera__presets { flex-direction: row; }
  .event-camera__zoom input { writing-mode: horizontal-tb; direction: ltr; width: clamp(40px, 16vw, 120px); height: 30px; }
}


/* Classic Editorial shutter contrast */
.event-camera.ce .event-camera__shutter {
  border: 2px solid #f8f7f2;
  background: rgba(20, 20, 20, 0.55);
  box-shadow: 0 3px 16px rgba(0, 0, 0, 0.35);
}

.event-camera.ce .event-camera__shutter span {
  background: linear-gradient(145deg, #ffffff, #e8e6df);
  color: #171717;
}

</style>
