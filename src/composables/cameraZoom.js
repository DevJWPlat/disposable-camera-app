// Zoom values are relative to the active camera's initial view, not guessed lens labels.
export const DIGITAL_MAX = 4
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export function readTrackZoom(track) {
  try {
    const value = track?.getSettings?.()?.zoom
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

export function zoomCapabilities(track) {
  const current = readTrackZoom(track)
  try {
    const z = track?.getCapabilities?.()?.zoom
    if (current !== null && Number.isFinite(z?.min) && Number.isFinite(z?.max)
      && z.min > 0 && z.max > z.min && current >= z.min && current <= z.max) {
      return { native: z, base: current, min: z.min / current, max: Math.max(DIGITAL_MAX, z.max / current) }
    }
  } catch { /* No native zoom. */ }
  return { native: null, base: current ?? 1, min: 1, max: DIGITAL_MAX }
}

export function nativeTarget(target, base, range) {
  let value = clamp(target * base, range.min, range.max)
  if (Number.isFinite(range.step) && range.step > 0) {
    value = clamp(range.min + Math.round((value - range.min) / range.step) * range.step, range.min, range.max)
  }
  return value
}

export function digitalFactor(target, actual, base) {
  return clamp(target / (actual / base), 1, DIGITAL_MAX)
}

export function zoomCrop(width, height, digital = 1) {
  const factor = Math.max(1, Number.isFinite(digital) ? digital : 1)
  const sw = width / factor
  const sh = height / factor
  return { sx: (width - sw) / 2, sy: (height - sh) / 2, sw, sh }
}
