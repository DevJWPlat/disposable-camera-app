<script setup>
// The yearly pass offer. On Your events it stands alone; at payment it says
// what the pass would mean for the event being paid for.
import { ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import { money, pricing } from './useAccount.js'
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

async function manage() {
  busy.value = true
  message.value = ''
  try {
    window.location.href = (await apiRequest('/api/account/pass/manage', { method: 'POST', body: '{}' })).url
  } catch (err) {
    message.value = err.message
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
    <template v-if="pricing.pass.active">
      <p class="ac-kicker ac-kicker--light">YEARLY PASS</p>
      <h2 class="ac-pass__title">Your pass is active</h2>
      <p class="ac-pass__text">Events up to {{ pricing.pass.maxGuests }} guests go live without paying again. {{ pricing.pass.renews ? 'Renews' : 'Ends' }} on {{ longDate(pricing.pass.until) }}.</p>
      <button v-if="pricing.paymentsOn" class="ac-btn ac-btn--light ac-btn--small" type="button" :disabled="busy" @click="manage">{{ busy ? 'One moment…' : 'Manage your pass' }}</button>
      <p v-if="message" class="ac-pass__msg" role="status">{{ message }}</p>
    </template>
    <template v-else>
      <div class="ac-pass__head">
        <p class="ac-kicker ac-kicker--light">YEARLY PASS</p>
        <p class="ac-pass__price"><strong>{{ money(pricing.pass.pence) }}</strong><span>a year</span></p>
      </div>
      <h2 class="ac-pass__title">Planning lots of events?</h2>
      <p class="ac-pass__text">Unlimited events for up to {{ pricing.pass.maxGuests }} guests each. Bigger events just pay the difference. Renews yearly, cancel any&nbsp;time.</p>
      <p v-if="quote" class="ac-pass__this">{{ forThisEvent() }}</p>
      <button class="ac-btn ac-btn--light" type="button" :disabled="busy" @click="buy">{{ busy ? 'One moment…' : 'Get the yearly pass' }}</button>
      <p v-if="message" class="ac-pass__msg" role="status">{{ message }}</p>
    </template>
  </section>
</template>
