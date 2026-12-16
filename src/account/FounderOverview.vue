<script setup>
import { computed, onMounted, ref } from 'vue'
import AcListbox from './AcListbox.vue'
import './founder-fields.css'
import { apiRequest } from '@/composables/api.js'
const range = ref('30')
const periodOptions = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
]
const data = ref(null)
const busy = ref(false)
const error = ref('')
const cash = n => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(n || 0) / 100)
const num = n => Number(n || 0).toLocaleString('en-GB')
const periodCards = computed(() => data.value ? [
  ...(data.value.payments ? [['Gross checkout payments', cash(data.value.payments.gross)]] : []),
  ['New non-founder accounts', num(data.value.customers.recent)],
  ...(data.value.payments ? [['Paid event checkouts', num(data.value.payments.paid_events)]] : []),
] : [])
const totalCards = computed(() => data.value ? [
  ['Registered non-founder accounts', num(data.value.customers.total)],
  ['Active recorded subscriptions', num(data.value.subscriptions.active)],
  ['Live cameras', num(data.value.events.live)],
  ['Draft events', num(data.value.events.drafts)],
  ['Stored photo records', num(data.value.photos.total)],
] : [])
async function load() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { data.value = (await apiRequest('/api/account/founder/overview?range=' + encodeURIComponent(range.value))).overview }
  catch (err) { data.value = null; error.value = err.message }
  finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <section class="fd-panel ac-card" aria-labelledby="fd-title">
    <div class="fd-head">
      <div><p class="ac-kicker">PRIVATE · FOUNDER</p><h2 id="fd-title" class="ac-h2">Business overview</h2><p class="ac-lead">Your platform at a glance.</p></div>
      <div class="fd-actions"><AcListbox v-model="range" label="Period" :options="periodOptions" :disabled="busy" @update:model-value="load" /><button class="ac-btn ac-btn--ghost ac-btn--small" type="button" :disabled="busy" @click="load">Refresh</button></div>
    </div>
    <p v-if="error" role="alert" class="ac-error">{{ error }}</p>
    <p v-if="busy" role="status">Loading business statistics…</p>
    <template v-if="data && !busy">
      <h3>Selected period</h3><div class="fd-grid"><div v-for="item in periodCards" :key="item[0]" class="fd-stat"><span>{{ item[0] }}</span><strong>{{ item[1] }}</strong></div></div>
      <h3>Current platform totals</h3><div class="fd-grid"><div v-for="item in totalCards" :key="item[0]" class="fd-stat"><span>{{ item[0] }}</span><strong>{{ item[1] }}</strong></div></div>
      <p class="fd-note"><template v-if="data.payments">Revenue includes recorded live Stripe checkout payments only, before fees and refunds. Subscription renewals are not yet included. {{ num(data.payments.test_payments) }} sandbox payment(s) excluded in this period. </template> Camera and photo totals include existing bespoke and demo events. Account and subscription totals reflect database records, not independently verified Stripe status.</p>
    </template>
  </section>
</template>

<style scoped>
.fd-panel { margin: 24px 0; padding: 24px; }
.fd-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:16px; }
.fd-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; font-size:14px; }
.fd-actions { align-items:center; gap:12px; }
.fd-actions :deep(.odc-field) { display:flex; align-items:center; gap:10px; }
.fd-actions :deep(.odc-listbox) { min-width:165px; }
@media (max-width:480px) { .fd-actions { width:100%; } .fd-actions :deep(.odc-field) { flex:1; } .fd-actions :deep(.odc-listbox) { flex:1; min-width:0; } }
.fd-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; }
.fd-stat { padding:16px; border:1px solid #e8e0f2; background:#f8f5ff; border-radius:12px; display:flex; flex-direction:column; gap:8px; }
.fd-stat span { font-size:13px; color:#5f5b56; }
.fd-stat strong { font-size:clamp(22px,3vw,30px); color:#101010; font-variant-numeric:tabular-nums; }
h3 { font-size:15px; margin:24px 0 10px; }
.fd-note { font-size:12px; color:#5f5b56; margin:18px 0 0; line-height:1.5; }
</style>
