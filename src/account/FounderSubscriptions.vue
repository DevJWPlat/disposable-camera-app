<script setup>
import { ref, onMounted } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import FounderReconciliation from './FounderReconciliation.vue'
const reconciliationAllowed=ref(false)
onMounted(async()=>{try{reconciliationAllowed.value=(await apiRequest('/api/account/founder/access')).founderAdmin===true}catch{reconciliationAllowed.value=false}})
import './founder-fields.css'
const detail=ref(null), amount=ref(5), reason=ref(''), requestId=ref('')
const data=ref(null),busy=ref(false),error=ref(''),q=ref(''),status=ref('all')
const options=[['all','All subscriptions'],['renewing','Renewing'],['cancelling','Pending cancellation'],['expired','Expired'],['syncing','Awaiting sync']].map(([value,label])=>({value,label}))
const label=v=>options.find(o=>o.value===v)?.label||v
const money=p=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(p/100)
const date=v=>v?new Date(v).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'Not recorded'
async function load(page=1){if(busy.value)return;busy.value=true;error.value='';try{data.value=await apiRequest('/api/account/founder/subscriptions?'+new URLSearchParams({q:q.value,status:status.value,page:String(page)}))}catch(e){data.value=null;error.value=e.message}finally{busy.value=false}}
function stripeLink(id,type){return 'https://dashboard.stripe.com/'+(data.value.stripeTest?'test/':'')+type+'/'+encodeURIComponent(id)}
async function openDetail(id){busy.value=true;error.value='';try{detail.value=await apiRequest('/api/account/founder/subscriptions/detail?'+new URLSearchParams({id}));amount.value=5;reason.value='';requestId.value=crypto.randomUUID()}catch(e){error.value=e.message}finally{busy.value=false}}
async function grant(){if(busy.value)return;busy.value=true;error.value='';try{detail.value=await apiRequest('/api/account/founder/subscriptions/detail?'+new URLSearchParams({id:detail.value.subscription.id}),{method:'POST',body:JSON.stringify({amount:amount.value,reason:reason.value,requestId:requestId.value})});requestId.value=crypto.randomUUID();reason.value=''}catch(e){error.value=e.message}finally{busy.value=false}}
function back(){detail.value=null;load()}
onMounted(()=>load())
</script>
<template>
<section class="ac-card fs-panel">
 <p class="ac-kicker">FOUNDER · SUBSCRIPTIONS</p><h2 class="ac-h2">Subscription management</h2><p class="ac-lead">Monitor yearly passes, renewals and event allowances.</p>
 <p class="fs-note">Based on locally recorded subscription state, not a live Stripe reconciliation. Founder and staff benefits are excluded unless a staff member separately purchases a yearly pass.</p>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p>
 <template v-if="detail">
 <button class="ac-btn ac-btn--ghost" @click="back" :disabled="busy">Back to subscriptions</button>
 <h3>{{detail.subscription.name||detail.subscription.email}}</h3><p>{{detail.subscription.email}}</p>
 <p>Renewal / expiry: {{date(detail.subscription.pass_until)}}</p><p>{{detail.subscription.used}} of {{detail.subscription.event_limit}} used · {{detail.subscription.reserved}} reserved · {{Math.max(0,detail.subscription.event_limit-detail.subscription.used-detail.subscription.reserved)}} available</p>
 <p>{{detail.subscription.event_limit-30}} bonus events for this period.</p>
 <form v-if="detail.canGrant && detail.subscription.canReceive" class="fs-member" @submit.prevent="grant"><h3>Grant additional events</h3><label class="odc-field"><span class="odc-field__label">Additional events</span><input class="odc-input" type="number" min="1" max="100" v-model.number="amount" required :disabled="busy" /></label><label class="odc-field"><span class="odc-field__label">Reason</span><textarea class="odc-input" v-model.trim="reason" maxlength="500" required :disabled="busy" /></label><p>Expires at the next subscription renewal. Larger packages still pay the usual upgrade price.</p><button class="ac-btn ac-btn--primary" :disabled="busy || !reason">Confirm allowance adjustment</button></form>
 <h3>Allowance history</h3><p v-if="!detail.grants.length">No grants yet.</p><article v-for="(g,i) in detail.grants" :key="i" class="fs-member"><strong>+{{g.amount}} events</strong><p>{{g.reason}}</p><p>{{date(g.created_at)}} · {{g.current_period?'Current period':'Previous period'}}</p></article>
 <h3>Current period usage (latest 100)</h3><article v-for="e in detail.usage" :key="e.event_id" class="fs-member"><strong>{{e.title||'Event '+e.event_id}}</strong><p>{{date(e.activated_at)}}</p></article>
 </template><template v-else>
 <FounderReconciliation v-if="reconciliationAllowed" />
 <div v-if="data" class="fs-grid">
  <article v-for="item in [['Active passes',data.summary.active],['Renewing in 30 days',data.summary.due],['Pending cancellation',data.summary.cancelling],['Expired',data.summary.expired],['Awaiting sync',data.summary.syncing]]" :key="item[0]" class="fs-stat"><span>{{item[0]}}</span><strong>{{item[1]}}</strong></article>
  <template v-if="data.financial"><article class="fs-stat"><span>Estimated annual recurring revenue</span><strong>{{money(data.financial.annualPence)}}</strong></article><article class="fs-stat"><span>Monthly equivalent</span><strong>{{money(data.financial.monthlyPence)}}</strong></article></template>
 </div>
 <p v-if="data?.financial" class="ac-small">Estimate at current list price for renewing passes only; excludes cancellations, refunds, fees and tax adjustments. {{data.stripeTest?'Test environment — not real revenue.':''}}</p>
 <h3>Yearly pass customers</h3>
 <form class="fs-filters" @submit.prevent="load(1)"><label class="odc-field"><span class="odc-field__label">Search customers</span><input class="odc-input" v-model="q" placeholder="Name or email" maxlength="150" :disabled="busy" /></label><AcListbox v-model="status" :options="options" label="Status" :disabled="busy"/><button class="ac-btn ac-btn--primary" :disabled="busy">Search</button></form>
 <p v-if="busy" role="status">Loading subscriptions…</p>
 <template v-else-if="data"><p v-if="!data.rows.length">No subscriptions match your filters.</p><article v-for="r in data.rows" :key="r.id" class="fs-member"><div class="fs-head"><div><h3>{{r.name||r.email}}</h3><p v-if="r.name && r.name.toLowerCase()!==r.email.toLowerCase()">{{r.email}}</p></div><span class="fs-tag">{{label(r.status)}}</span></div><p>Renewal / expiry: {{date(r.pass_until)}}</p><template v-if="r.status!=='syncing' && r.status!=='expired'"><p>{{r.used}} of {{r.event_limit}} events used · {{r.reserved}} reserved</p><progress :value="Math.min(r.event_limit,r.used+r.reserved)" :max="r.event_limit" aria-label="Annual allowance used or reserved"/></template><div class="fs-actions"><button class="ac-btn ac-btn--ghost ac-btn--small" @click="openDetail(r.id)">View subscription</button><a v-if="r.stripe_subscription_id" :href="stripeLink(r.stripe_subscription_id,'subscriptions')" target="_blank" rel="noopener noreferrer" class="ac-btn ac-btn--ghost ac-btn--small">View in Stripe</a></div></article><div class="fs-head"><button class="ac-btn ac-btn--ghost" :disabled="data.page<=1" @click="load(data.page-1)">Previous</button><span>Page {{data.page}} · {{data.total}} records</span><button class="ac-btn ac-btn--ghost" :disabled="data.page*data.pageSize>=data.total" @click="load(data.page+1)">Next</button></div></template>
</template>
</section>
</template>
<style scoped>
.fs-panel{padding:clamp(16px,3vw,32px);margin:24px 0;display:grid;gap:18px;overflow-wrap:anywhere}.fs-panel h2,.fs-panel h3,.fs-panel p{margin:0}.fs-note{padding:14px;border-radius:12px;background:#f4efff;color:#5125b5;font-size:14px}.fs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:14px}.fs-stat,.fs-member{border:1px solid #e4dfeb;border-radius:16px;padding:18px;display:grid;gap:12px}.fs-stat span{font-size:14px}.fs-stat strong{font-size:28px;color:#5125b5}.fs-filters{display:grid;grid-template-columns:2fr 1fr auto;gap:12px;align-items:end}.fs-head,.fs-actions{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}.fs-actions{justify-content:flex-start}.fs-tag{background:#eee7ff;color:#5125b5;border-radius:30px;padding:6px 12px;font-size:13px}.fs-member progress{width:100%;height:8px;accent-color:#7437ff}@media(max-width:650px){.fs-filters{grid-template-columns:1fr}}
</style>
