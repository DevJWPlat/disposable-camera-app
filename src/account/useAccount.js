import { ref } from 'vue'
import { apiRequest } from '@/composables/api.js'

// The signed-in customer, shared by every account page.
export const account = ref(null)
let loaded = false

export async function loadAccount({ force = false } = {}) {
  if (loaded && !force) return account.value
  try {
    const data = await apiRequest('/api/account/me')
    account.value = data.account
  } catch {
    account.value = null
  }
  loaded = true
  return account.value
}

export function setAccount(value) {
  account.value = value
  loaded = true
}

export async function signOut() {
  try {
    await apiRequest('/api/account/logout', { method: 'POST', body: '{}' })
  } finally {
    setAccount(null)
  }
}

// Prices and the account's yearly pass (from the Worker, one source of truth).
export const pricing = ref(null)
export async function loadPricing({ force = false } = {}) {
  if (pricing.value && !force) return pricing.value
  pricing.value = await apiRequest('/api/account/pricing')
  return pricing.value
}

export function money(pence) {
  const pounds = Number(pence || 0) / 100
  return `£${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)}`
}

// What going live would cost for a guest tier, given the pass.
export function quoteFor(guests, data = pricing.value) {
  if (!data) return null
  const tier = data.tiers.find((t) => t.guests === Number(guests))
  if (!tier) return null
  const covered = data.tiers.find((t) => t.guests === data.pass.maxGuests).pence
  const eligible = data.pass.active && data.pass.eligible
  const staff = data.staff
  const freeStaff = staff && (staff.unlimited || staff.remaining > 0) && tier.guests <= staff.maxGuests
  const discount = !eligible && !freeStaff && staff ? Number(staff.discountPercent || 0) : 0
  const payPence = data.pass.founder ? 0 : eligible ? Math.max(0, tier.pence - covered) : Math.round(tier.pence * (100-discount)/100)
  return { guests: tier.guests, fullPence: tier.pence, payPence, staffDiscountPercent: discount, includedInPass: Boolean(eligible && payPence === 0) }
}

// After Stripe sends people back, the payment is confirmed by Stripe's
// notification a moment later. This checks every 2 seconds until it lands.
export async function waitUntil(load, done, { tries = 20, every = 2000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const value = await load().catch(() => null)
    if (value && done(value)) return value
    await new Promise((r) => setTimeout(r, every))
  }
  return null
}

// Removes ?paid=1 or ?pass=1 from the address once handled.
export function clearQuery() {
  window.history.replaceState(window.history.state, '', window.location.pathname)
}
