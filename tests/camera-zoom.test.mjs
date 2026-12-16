import test from 'node:test'
import assert from 'node:assert/strict'
import { zoomCapabilities, nativeTarget, digitalFactor, zoomCrop } from '../src/composables/cameraZoom.js'

const fake = (zoom, range) => ({
  getSettings: () => ({ zoom }),
  getCapabilities: () => ({ zoom: range }),
})

test('no native zoom: never simulate ultra-wide', () => {
  assert.deepEqual(zoomCapabilities({}), { native: null, base: 1, min: 1, max: 4 })
})
test('Honor-like native 1–8 range has no 0.5 preset', () => {
  const z = zoomCapabilities(fake(1, { min: 1, max: 8, step: .1 }))
  assert.equal(z.min, 1)
  assert.equal(z.max, 8)
})
test('genuine native wide and relative baseline', () => {
  const z = zoomCapabilities(fake(2, { min: 1, max: 8, step: .1 }))
  assert.equal(z.min, .5)
  assert.equal(z.max, 4)
  assert.equal(nativeTarget(.5, z.base, z.native), 1)
})
test('native plus digital remainder; no simulated shrinking', () => {
  assert.equal(digitalFactor(4, 2, 1), 2)
  assert.equal(digitalFactor(.5, 1, 1), 1)
  assert.equal(digitalFactor(10, 1, 1), 4)
  assert.equal(nativeTarget(3, 1, { min: 1, max: 2, step: .1 }), 2)
})
test('digital crop matches centre and retains camera proportions', () => {
  assert.deepEqual(zoomCrop(1920, 1440, 2), { sx: 480, sy: 360, sw: 960, sh: 720 })
  assert.deepEqual(zoomCrop(1440, 1920, 1), { sx: 0, sy: 0, sw: 1440, sh: 1920 })
})
