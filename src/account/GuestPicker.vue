<script setup>
// Guest tiers with their prices. With a yearly pass, small events show as
// included and bigger ones show the difference.
import { money, pricing, quoteFor } from './useAccount.js'

defineProps({
  modelValue: { type: Number, default: 50 },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

function priceLabel(guests) {
  const q = quoteFor(guests)
  if (!q) return ''
  if (q.includedInPass) return 'Included'
  return money(pricing.value?.pass.active ? q.payPence : q.fullPence)
}
</script>

<template>
  <div v-if="pricing" class="ac-tiers" role="radiogroup" aria-label="Number of guests">
    <button
      v-for="tier in pricing.tiers"
      :key="tier.guests"
      type="button"
      role="radio"
      class="ac-tier"
      :class="{ 'ac-tier--on': modelValue === tier.guests }"
      :aria-checked="modelValue === tier.guests"
      :disabled="disabled"
      @click="emit('update:modelValue', tier.guests)"
    >
      <span>Up to {{ tier.guests }}</span>
      <strong>{{ priceLabel(tier.guests) }}</strong>
      <small v-if="pricing.pass.active">with your pass</small>
    </button>
    <a class="ac-tier ac-tier--quote" href="https://onlinedisposablecamera.co.uk/#contact">
      <span>More than 250</span>
      <strong>Ask me</strong>
    </a>
  </div>
</template>
