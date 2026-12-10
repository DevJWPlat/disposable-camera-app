<script setup>
// The yearly pass offer. On Your events it stands alone; at payment it says
// what the pass would mean for the event being paid for.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { apiRequest } from '@/composables/api.js'
import { money, pricing, loadPricing } from './useAccount.js'
import { longDate } from '@/composables/eventFormat.js'

const props = defineProps({
  // The event's quote when shown at payment, otherwise null.
  quote: { type: Object, default: null },
  compact: { type: Boolean, default: false },
})

const busy = ref(false)
const message = ref('')

async function buy() {
  busy.value = true
  message.value = ''
  try {
    const data = await apiRequest('/api/account/pass/checkout', {
      method: 'POST',
      body: JSON.stringify({ returnPath: window.location.pathname }),
    })
    window.location.href = data.url
  } catch (err) {
    message.value = err.message
    busy.value = false
  }
}

let refreshOnReturn = false
let refreshing = false

async function refreshPass() {
  if (!refreshOnReturn || refreshing || document.hidden) return

  refreshing = true
  try {
    await loadPricing({ force: true })
  } catch {
    // Keep the existing pricing if the refresh fails.
  } finally {
    refreshing = false
  }
}

onMounted(() => {
  window.addEventListener('focus', refreshPass)
  document.addEventListener('visibilitychange', refreshPass)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshPass)
  document.removeEventListener('visibilitychange', refreshPass)
})

async function manage() {
  if (busy.value) return

  busy.value = true
  message.value = ''

  // Open synchronously to avoid browser popup blockers.
  const portal = window.open('about:blank', '_blank')

  if (!portal) {
    message.value = 'Please allow popups to manage your pass.'
    busy.value = false
    return
  }

  portal.opener = null

  try {
    const data = await apiRequest('/api/account/pass/manage', {
      method: 'POST',
      body: '{}',
    })

    if (portal.closed) {
      message.value = 'The new tab was closed. Please try again.'
      return
    }

    refreshOnReturn = true
    portal.location.replace(data.url)
  } catch (err) {
    portal.close()
    message.value = err.message
  } finally {
    busy.value = false
  }
}

function forThisEvent() {
  const q = props.quote
  if (!q || !pricing.value) return ''
  const max = pricing.value.pass.maxGuests
  if (q.guests <= max) return 'This event would be included.'
  const covered = pricing.value.tiers.find((t) => t.guests === max).pence
  return `You’d pay just ${money(q.fullPence - covered)} for this one.`
}
</script>

<template>
  <section v-if="pricing" class="ac-pass" :class="{ 'ac-pass--compact': compact }">
    <template v-if="pricing.pass.founder">
      <p class="ac-kicker ac-kicker--light">FOUNDER'S PASS</p>
      <h2 class="ac-pass__title">Your lifetime pass is active</h2>
      <p class="ac-pass__text">Unlimited events, all available guest packages and no expiry.</p>
      <p class="ac-pass__this">∞ Unlimited events · No renewal required</p>
    </template>
    <template v-else-if="pricing.pass.active">
      <p class="ac-kicker ac-kicker--light">YEARLY PASS</p>
      <h2 class="ac-pass__title">Your pass is active</h2>
      <p class="ac-pass__text">Up to {{ pricing.pass.eventLimit }} events per paid year. Events up to {{ pricing.pass.maxGuests }} guests are included; larger events pay the difference. {{ pricing.pass.renews ? 'Renews' : 'Ends' }} on {{ longDate(pricing.pass.until) }}.</p>
      <template v-if="!pricing.pass.syncing">
        <p class="ac-pass__this"><strong>{{ pricing.pass.used }} of {{ pricing.pass.eventLimit }} events used</strong> · {{ pricing.pass.remaining }} remaining</p>
        <progress :value="pricing.pass.used" :max="pricing.pass.eventLimit" aria-label="Yearly pass event usage" style="width:100%;accent-color:currentColor"></progress>
        <p v-if="pricing.pass.reserved" class="ac-pass__text">{{ pricing.pass.reserved }} allowance slot(s) held by open checkouts.</p>
        <p v-if="!pricing.pass.remaining" class="ac-pass__text">You have used your yearly allowance. Additional events are available at normal prices.</p>
      </template>
      <p v-else class="ac-pass__msg">Your paid allowance is being synchronised. Please contact us before paying again.</p>
      <button v-if="pricing.paymentsOn" class="ac-btn ac-btn--light ac-btn--small" type="button" :disabled="busy" @click="manage">{{ busy ? 'One moment…' : 'Manage your pass' }}
        <span v-if="!busy" aria-hidden="true">↗</span>
      </button>
      <p v-if="message" class="ac-pass__msg" role="status">{{ message }}</p>
    </template>
    <template v-else>
      <div class="ac-pass__head">
        <p class="ac-kicker ac-kicker--light">YEARLY PASS</p>
        <p class="ac-pass__price"><strong>{{ money(pricing.pass.pence) }}</strong><span>a year</span></p>
      </div>
      <h2 class="ac-pass__title">Planning lots of events?</h2>
      <p class="ac-pass__text">Up to {{ pricing.pass.eventLimit }} events per subscription year, for up to {{ pricing.pass.maxGuests }} guests each. Bigger events just pay the difference. Renews yearly, cancel any&nbsp;time.</p>
      <p v-if="quote" class="ac-pass__this">{{ forThisEvent() }}</p>
      <button class="ac-btn ac-btn--light" type="button" :disabled="busy" @click="buy">{{ busy ? 'One moment…' : 'Get the yearly pass' }}</button>
      <p v-if="message" class="ac-pass__msg" role="status">{{ message }}</p>
    </template>
  </section>
</template>
