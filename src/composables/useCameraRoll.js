// The camera engine every theme shares: guest session, live camera, flash,
// capture, thumbnail and upload. Ported from the Caz & Dan camera, which ran
// a real wedding. A theme view only supplies the template and styles.
//
//   const cam = useCameraRoll()
//   <video :ref="cam.videoRef" ...>  <canvas :ref="cam.canvasRef" ...>
//
// A shot only comes off the roll after the server confirms the upload.

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { API_BASE_URL } from '@/utils/api.js'
import { generateId } from '@/utils/id.js'
import { eventConfig } from '@/config/event.js'
import { DIGITAL_MAX, zoomCapabilities, readTrackZoom, nativeTarget, digitalFactor, zoomCrop } from './cameraZoom.js'

function createThumbnailBlob(file, maxWidth = 400, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(objectUrl)
      try {
        const scale = Math.min(1, maxWidth / image.naturalWidth)
        const width = Math.max(1, Math.round(image.naturalWidth * scale))
        const height = Math.max(1, Math.round(image.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        if (!context) return reject(new Error('No canvas context'))
        canvas.width = width
        canvas.height = height
        context.drawImage(image, 0, 0, width, height)
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Thumbnail encode failed'))), 'image/jpeg', quality)
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Thumbnail failed'))
      }
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Image load failed'))
    }
    image.src = objectUrl
  })
}

function canvasToBlob(canvas, quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not capture photograph'))), 'image/jpeg', quality)
  })
}

async function parseJsonResponse(response) {
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new Error(text || 'Invalid server response')
  }
  if (!response.ok) throw new Error(data?.error || `Request failed with status ${response.status}`)
  return data
}

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))

export function useCameraRoll({ finishedPath = '/finished' } = {}) {
  const router = useRouter()

  const videoRef = ref(null)
  const backdropRef = ref(null)
  const canvasRef = ref(null)

  const shotsRemaining = ref(eventConfig.maxShots)
  const loading = ref(true)
  const uploading = ref(false)
  const error = ref('')
  const session = ref(null)
  const captureFlash = ref(false)
  const captureFlashDuration = ref(760)
  const flashEnabled = ref(false)
  const hardwareTorchAvailable = ref(false)
  const cameraStarting = ref(false)
  const cameraReady = ref(false)
  const switchingCamera = ref(false)
  const freezeFrame = ref('')
  const cameraError = ref('')
  const facingMode = ref('environment')

  const zoomRange = ref({ min: 1, max: DIGITAL_MAX })
  const zoomValue = ref(1)
  const zoomInput = ref(1)
  const digitalZoom = ref(1)
  const zoomBusy = ref(false)
  const zoomPresets = computed(() => [.5, 1, 2, 3].filter(value =>
    value >= zoomRange.value.min && value <= zoomRange.value.max))

  let nativeRange = null
  let nativeBase = 1
  let nativeActual = 1
  let zoomQueued = null
  let zoomGeneration = 0
  let cameraStream = null
  let memoryDeviceToken = null

  // Bound startup waits; dispose of streams delivered after a timeout.
  function startupDeadline(promise, ms, message, onLate) {
    return new Promise((resolve, reject) => {
      let expired = false
      const timer = window.setTimeout(() => {
        expired = true
        reject(new Error(message))
      }, ms)
      Promise.resolve(promise).then(value => {
        window.clearTimeout(timer)
        if (expired) { onLate?.(value); return }
        resolve(value)
      }, err => {
        window.clearTimeout(timer)
        if (!expired) reject(err)
      })
    })
  }
  let disposed = false
  let flashTimer
  let detachTrackEnded = null

  // Same keys as the bespoke views, so a guest keeps their roll.
  const STORAGE_KEYS = {
    deviceToken: `disposable_camera_${eventConfig.slug}_device_token`,
    sessionId: `disposable_camera_${eventConfig.slug}_session_id`,
  }

  const isFrontCamera = computed(() => facingMode.value === 'user')
  const remainingCounter = computed(() => String(Math.max(0, shotsRemaining.value)).padStart(2, '0'))
  const shotsTaken = computed(() => Math.max(0, eventConfig.maxShots - shotsRemaining.value))

  function getDeviceToken() {
    if (memoryDeviceToken) return memoryDeviceToken
    // Do not silently create a new roll if persistent storage is blocked.
    let token
    try {
      token = localStorage.getItem(STORAGE_KEYS.deviceToken)
      if (!token) {
        token = generateId()
        localStorage.setItem(STORAGE_KEYS.deviceToken, token)
      }
    } catch {
      throw new Error('Browser storage is unavailable. Allow site storage or open this camera in a regular browser tab.')
    }
    memoryDeviceToken = token
    return token
  }

  async function startSession() {
    loading.value = true
    error.value = ''
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(`${API_BASE_URL}/api/session/start`, {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceToken: getDeviceToken() }),
      })
      const data = await parseJsonResponse(response)
      if (!data?.ok || !data?.session) throw new Error(data?.error || 'Failed to start session')
      if (disposed) return false
      session.value = data.session
      shotsRemaining.value = Number(data.session.shots_remaining || 0)
      try { localStorage.setItem(STORAGE_KEYS.sessionId, data.session.id) } catch { /* Session is already available in memory. */ }
      if (shotsRemaining.value <= 0) {
        router.push(finishedPath)
        return false
      }
      return true
    } catch (err) {
      error.value = err.name === 'AbortError' ? 'The server took too long to respond. Try again.' : (err.message || 'Something went wrong')
      console.error('startSession failed:', err)
      return false
    } finally {
      window.clearTimeout(timer)
      loading.value = false
    }
  }

  const getActiveVideoTrack = () => cameraStream?.getVideoTracks?.()[0] || null

  function resetZoom() {
    zoomGeneration++
    zoomQueued = null
    zoomBusy.value = false
    nativeRange = null
    nativeBase = nativeActual = 1
    zoomRange.value = { min: 1, max: DIGITAL_MAX }
    zoomInput.value = zoomValue.value = digitalZoom.value = 1
  }

  function setupZoom(track) {
    const caps = zoomCapabilities(track)
    nativeRange = caps.native
    nativeBase = nativeActual = caps.base
    zoomRange.value = { min: caps.min, max: caps.max }
  }

  // Serialize native constraints; keep only the latest slider request.
  async function requestZoom(value) {
    const track = getActiveVideoTrack()
    const number = Number(value)
    if (!track || !cameraReady.value || uploading.value || !Number.isFinite(number)) return
    zoomQueued = Math.max(zoomRange.value.min, Math.min(zoomRange.value.max, number))
    zoomInput.value = zoomQueued
    if (zoomBusy.value) return
    const generation = zoomGeneration
    zoomBusy.value = true
    try {
      while (zoomQueued !== null && generation === zoomGeneration) {
        const target = zoomQueued
        zoomQueued = null
        if (nativeRange) {
          const desired = nativeTarget(target, nativeBase, nativeRange)
          try {
            await track.applyConstraints({ ...track.getConstraints?.(), zoom: { exact: desired } })
            if (generation !== zoomGeneration) return
            const confirmed = readTrackZoom(track)
            if (confirmed !== null) nativeActual = confirmed
            if (confirmed === null || Math.abs(confirmed - desired) > Math.max(.02, (nativeRange.step || 0) / 2 + .001)) {
              throw new Error('Native zoom not confirmed')
            }
          } catch {
            if (generation !== zoomGeneration) return
            nativeActual = readTrackZoom(track) ?? nativeActual
            nativeRange = null
            // Cannot zoom out digitally below the actual optical view.
            const min = nativeActual / nativeBase
            zoomRange.value = { min, max: min * DIGITAL_MAX }
          }
        }
        digitalZoom.value = digitalFactor(target, nativeActual, nativeBase)
        zoomValue.value = nativeActual / nativeBase * digitalZoom.value
      }
    } finally {
      if (generation === zoomGeneration) {
        zoomInput.value = zoomValue.value
        zoomBusy.value = false
      }
    }
  }

  function refreshTorchCapability() {
    hardwareTorchAvailable.value = false
    if (isFrontCamera.value) return
    const track = getActiveVideoTrack()
    if (!track) return
    try {
      hardwareTorchAvailable.value = track.getCapabilities?.()?.torch === true
    } catch {
      hardwareTorchAvailable.value = false
    }
  }

  async function setHardwareTorch(enabled) {
    if (isFrontCamera.value) return false
    const track = getActiveVideoTrack()
    if (!track || track.readyState !== 'live') return false
    try {
      const capabilities = track.getCapabilities?.()
      if (capabilities && capabilities.torch !== true) {
        hardwareTorchAvailable.value = false
        return false
      }
      const constraints = track.getConstraints?.() || {}
      const advanced = (constraints.advanced || []).map(({ torch, ...other }) => other)
      await track.applyConstraints({ ...constraints, advanced: [...advanced, { torch: enabled }] })
      hardwareTorchAvailable.value = true
      return true
    } catch (err) {
      if (enabled) console.info('Hardware torch unavailable, using screen flash fallback.', err)
      hardwareTorchAvailable.value = false
      return false
    }
  }

  function showScreenFlash(duration = 760) {
    captureFlashDuration.value = duration
    captureFlash.value = true
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => {
      captureFlash.value = false
    }, duration)
  }

  function stopCamera() {
    detachTrackEnded?.()
    detachTrackEnded = null
    resetZoom()
    if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop())
    cameraStream = null
    cameraReady.value = false
    hardwareTorchAvailable.value = false
    if (videoRef.value) videoRef.value.srcObject = null
    if (backdropRef.value) backdropRef.value.srcObject = null
  }

  async function startCamera() {
    if (disposed || cameraStarting.value || uploading.value || !session.value?.id || shotsRemaining.value <= 0) return
    cameraStarting.value = true
    cameraReady.value = false
    cameraError.value = ''
    stopCamera()
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support the in-site camera.')
      const stream = await startupDeadline(navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facingMode.value }, width: { ideal: 1920 }, height: { ideal: 1440 }, resizeMode: { ideal: 'none' } },
      }), 20000, 'Camera access timed out. Check your browser permissions and try again.', late => late.getTracks().forEach(track => track.stop()))
      if (disposed) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      cameraStream = stream
      await nextTick()
      if (disposed) return
      if (!videoRef.value) throw new Error('Camera preview is unavailable.')
      videoRef.value.srcObject = cameraStream
      if (backdropRef.value) {
        backdropRef.value.srcObject = cameraStream
        backdropRef.value.play().catch(() => {}) // Decorative only.
      }
      await startupDeadline(videoRef.value.play(), 10000, 'The camera preview took too long to open. Try again.')
      if (disposed) return
      const track = getActiveVideoTrack()
      const actualFacing = track?.getSettings?.()?.facingMode
      if (actualFacing === 'user' || actualFacing === 'environment') facingMode.value = actualFacing
      setupZoom(track)
      // Keep the temporary transition until a frame from the new camera arrives.
      if (switchingCamera.value && videoRef.value.requestVideoFrameCallback) {
        await new Promise(resolve => {
          const video = videoRef.value
          let id
          const timer = window.setTimeout(() => {
            if (id !== undefined) video.cancelVideoFrameCallback?.(id)
            resolve()
          }, 600)
          id = video.requestVideoFrameCallback(() => {
            window.clearTimeout(timer)
            resolve()
          })
        })
      }
      if (disposed) return
      if (track?.readyState !== 'live') throw new Error('Camera was interrupted. Try again.')
      cameraReady.value = true
      const handleEnded = () => {
        if (disposed || getActiveVideoTrack() !== track) return
        stopCamera()
        cameraError.value = 'Camera was interrupted. Try again.'
      }
      track.addEventListener?.('ended', handleEnded)
      detachTrackEnded = () => track.removeEventListener?.('ended', handleEnded)
      refreshTorchCapability()
    } catch (err) {
      if (disposed) return
      stopCamera()
      console.error('startCamera failed:', err)
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        cameraError.value = 'Camera access was denied. Allow camera permission in your browser settings, then try again.'
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        cameraError.value = 'No camera could be found on this device.'
      } else if (err?.name === 'NotReadableError') {
        cameraError.value = 'Your camera is being used by another app. Close it and try again.'
      } else {
        cameraError.value = err?.message || 'The camera could not be started.'
      }
    } finally {
      cameraStarting.value = false
      switchingCamera.value = false
      freezeFrame.value = ''
    }
  }

  async function retryCamera() {
    if (disposed || loading.value || cameraStarting.value || uploading.value) return
    if (session.value?.id || await startSession()) await startCamera()
  }

  async function switchCamera() {
    if (!cameraReady.value || disposed || cameraStarting.value || uploading.value || zoomBusy.value) return
    // Retain a low-resolution, blurred transition frame in memory only.
    // This is never uploaded or used as a guest photograph.
    const video = videoRef.value
    try {
      if (video?.videoWidth && video.videoHeight) {
        const { sx, sy, sw, sh } = zoomCrop(video.videoWidth, video.videoHeight, digitalZoom.value)
        const scale = Math.min(1, 640 / Math.max(sw, sh))
        const frame = document.createElement('canvas')
        frame.width = Math.max(1, Math.round(sw * scale))
        frame.height = Math.max(1, Math.round(sh * scale))
        const context = frame.getContext('2d')
        if (context) {
          if (isFrontCamera.value) {
            context.translate(frame.width, 0)
            context.scale(-1, 1)
          }
          context.drawImage(video, sx, sy, sw, sh, 0, 0, frame.width, frame.height)
          freezeFrame.value = frame.toDataURL('image/jpeg', .6)
        }
      }
    } catch { freezeFrame.value = '' }
    switchingCamera.value = true
    facingMode.value = facingMode.value === 'environment' ? 'user' : 'environment'
    await startCamera()
  }

  function toggleFlash() {
    flashEnabled.value = !flashEnabled.value
  }

  async function uploadFile(file) {
    if (!session.value?.id) throw new Error('No active session found')
    const formData = new FormData()
    formData.append('sessionId', session.value.id)
    formData.append('photo', file, file.name || 'photograph.jpg')
    try {
      formData.append('thumbnail', await createThumbnailBlob(file), 'thumbnail.jpg')
    } catch (err) {
      console.warn('Thumbnail generation skipped:', err)
    }
    const response = await fetch(`${API_BASE_URL}/api/photo/upload`, { method: 'POST', body: formData })
    const data = await parseJsonResponse(response)
    if (!data?.ok || !data?.session) throw new Error(data?.error || 'Upload failed')
    session.value = data.session
    shotsRemaining.value = Number(data.session.shots_remaining || 0)
    try { navigator.vibrate?.(50) } catch { /* Haptics are optional. */ }
    if (!disposed && shotsRemaining.value <= 0) {
      stopCamera()
      router.push(finishedPath)
    }
  }

  async function takePicture() {
    if (!cameraReady.value || uploading.value || loading.value || zoomBusy.value || shotsRemaining.value <= 0) return
    const video = videoRef.value
    const canvas = canvasRef.value
    if (!video || !canvas) {
      cameraError.value = 'The camera is not ready yet.'
      return
    }
    if (!video.videoWidth || !video.videoHeight) {
      cameraError.value = 'Wait for the camera to finish loading.'
      return
    }
    const context = canvas.getContext('2d')
    if (!context) {
      cameraError.value = 'The photograph could not be captured.'
      return
    }

    error.value = ''
    uploading.value = true
    let hardwareTorchUsed = false

    try {
      if (flashEnabled.value) {
        hardwareTorchUsed = await setHardwareTorch(true)
        if (hardwareTorchUsed) {
          // Let auto exposure react to the light before capturing.
          await sleep(520)
        } else {
          // Front camera or no torch: a longer screen flash lights the subject.
          showScreenFlash(760)
          await sleep(320)
        }
      }

      if (disposed || !cameraReady.value || !video.videoWidth || !video.videoHeight) throw new Error('Camera is no longer available')
      // Crop exactly the same central area as the scaled sharp preview.
      const { sx, sy, sw, sh } = zoomCrop(video.videoWidth, video.videoHeight, digitalZoom.value)
      canvas.width = Math.max(1, Math.round(sw))
      canvas.height = Math.max(1, Math.round(sh))
      if (isFrontCamera.value) {
        context.save()
        context.translate(canvas.width, 0)
        context.scale(-1, 1)
        context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        context.restore()
      } else {
        context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
      }

      if (!captureFlash.value) showScreenFlash(220)

      if (hardwareTorchUsed) {
        await sleep(120)
        await setHardwareTorch(false)
        hardwareTorchUsed = false
      }

      const photoBlob = await canvasToBlob(canvas)
      const photoFile = new File([photoBlob], `${eventConfig.slug}-${Date.now()}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
      await uploadFile(photoFile)
    } catch (err) {
      error.value = err.message || 'Photo upload failed'
      console.error('takePicture failed:', err)
    } finally {
      if (hardwareTorchUsed) await setHardwareTorch(false)
      uploading.value = false
    }
  }

  async function resumeGrantedCamera() {
    if (document.visibilityState !== 'visible' || disposed || cameraReady.value
        || cameraStarting.value || uploading.value || !session.value?.id || shotsRemaining.value <= 0) return
    try {
      const permission = await navigator.permissions?.query({ name: 'camera' })
      if (permission?.state === 'granted' && document.visibilityState === 'visible'
          && !disposed && !cameraReady.value && !cameraStarting.value && !uploading.value) await startCamera()
    } catch { /* Safari and older browsers may not expose permission state. Retry stays available. */ }
  }
  onMounted(async () => {
    document.addEventListener('visibilitychange', resumeGrantedCamera)
    if (await startSession()) await startCamera()
  })
  onBeforeUnmount(() => {
    disposed = true
    window.clearTimeout(flashTimer)
    document.removeEventListener('visibilitychange', resumeGrantedCamera)
    freezeFrame.value = ''
    stopCamera()
  })

  return {
    videoRef,
    backdropRef,
    canvasRef,
    zoomRange,
    zoomValue,
    zoomInput,
    zoomBusy,
    zoomPresets,
    digitalZoom,
    requestZoom,
    shotsRemaining,
    shotsTaken,
    remainingCounter,
    loading,
    uploading,
    error,
    session,
    captureFlash,
    captureFlashDuration,
    flashEnabled,
    hardwareTorchAvailable,
    cameraStarting,
    cameraReady,
    cameraError,
    switchingCamera,
    freezeFrame,
    isFrontCamera,
    startCamera,
    retryCamera,
    switchCamera,
    toggleFlash,
    takePicture,
  }
}
