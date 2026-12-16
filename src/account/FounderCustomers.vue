<script setup>
import { onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import './founder-fields.css'
const query=ref(''), applied=ref(''), rows=ref([]), total=ref(0), page=ref(1), busy=ref(false), error=ref(''), detail=ref(null)
const cash=n=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(n||0)/100)
const date=v=>v ? new Date(v).toLocaleDateString('en-GB') : '—'
function status(c){return c.founder_access?'Founder':c.pass_active&&c.has_subscription?'Recorded yearly pass':c.pass_active?'Manual pass':c.promo_uses?'Complimentary redeemed':c.gross?'Paid customer':'Registered'}
async function load(p=1){if(busy.value)return;busy.value=true;error.value='';detail.value=null;try{const d=await apiRequest('/api/account/founder/customers?'+new URLSearchParams({q:applied.value,page:String(p)}));rows.value=d.customers;total.value=d.total;page.value=d.page}catch(e){rows.value=[];total.value=0;error.value=e.message}finally{busy.value=false}}
function search(){applied.value=query.value.trim();load(1)}
async function open(c){if(busy.value)return;busy.value=true;error.value='';try{detail.value=await apiRequest('/api/account/founder/customer?'+new URLSearchParams({id:c.id}))}catch(e){error.value=e.message}finally{busy.value=false}}
onMounted(()=>load())
</script>
<template>
<section class="ac-card fc-panel" id="founder-customers">
 <div class="fc-head"><div><p class="ac-kicker">FOUNDER · CUSTOMERS</p><h2 class="ac-h2">Customers</h2><p class="ac-lead">Search and review registered accounts.</p></div><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="load(page)">Refresh</button></div>
 <p v-if="error" role="alert" class="ac-error">{{error}}</p><p v-if="busy" role="status">Loading customers…</p>
 <template v-if="!detail">
  <form class="fc-search" @submit.prevent="search"><label class="odc-field"><span class="odc-field__label">Search customers</span><input class="odc-input" v-model="query" maxlength="254" placeholder="Name or email address" :disabled="busy" /></label><button class="ac-btn ac-btn--primary" :disabled="busy">Search</button><button type="button" class="ac-btn ac-btn--ghost" :disabled="busy" @click="query='';search()">Clear</button></form>
  <p class="ac-small">{{total}} matching accounts · includes founder and local test accounts</p>
  <p v-if="!busy && !rows.length">No customers found.</p>
  <article v-for="c in rows" :key="c.id" class="fc-row"><div class="fc-identity"><strong>{{c.name||c.email}}</strong><p v-if="c.name && c.name.trim().toLowerCase() !== c.email.trim().toLowerCase()">{{c.email}}</p><span class="fc-tag">{{status(c)}}</span></div><div><strong v-if="c.gross !== undefined">{{cash(c.gross)}}</strong><p>{{c.events}} owned events · {{c.live_events}} live status</p></div><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="open(c)">View customer</button></article>
  <div class="fc-head fc-pages"><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy||page<=1" @click="load(page-1)">Previous</button><span>Page {{page}} of {{Math.max(1,Math.ceil(total/25))}}</span><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy||page*25>=total" @click="load(page+1)">Next</button></div>
 </template>
 <template v-else>
  <button type="button" class="ac-btn ac-btn--ghost ac-btn--small" @click="detail=null">Back to customers</button>
  <h3>{{detail.customer.name||detail.customer.email}}</h3><p v-if="detail.customer.name && detail.customer.name.trim().toLowerCase() !== detail.customer.email.trim().toLowerCase()">{{detail.customer.email}}</p><span class="fc-tag">{{status(detail.customer)}}</span>
  <dl class="fc-facts"><div><dt>Registered</dt><dd>{{date(detail.customer.created_at)}}</dd></div><div><dt>Last sign-in</dt><dd>{{date(detail.customer.last_login_at)}}</dd></div><div v-if="detail.customer.gross !== undefined"><dt>Gross live checkout payments</dt><dd>{{cash(detail.customer.gross)}}</dd></div><div><dt>Recorded pass expiry</dt><dd>{{detail.customer.founder_access?'Unlimited':date(detail.customer.pass_until)}}</dd></div><div><dt>Yearly allowance</dt><dd>{{detail.customer.founder_access?'Unlimited':detail.customer.pass_active&&detail.customer.has_period?Math.max(0,Number(detail.customer.event_limit)-Number(detail.customer.used)-Number(detail.customer.reserved))+' available · '+detail.customer.used+' used · '+detail.customer.reserved+' reserved':'Not available'}}</dd></div><div><dt>Complimentary redemptions</dt><dd>{{detail.customer.promo_uses}}</dd></div></dl>
  <h3>Owned events</h3><p v-if="!detail.events.length">No owned events.</p><article v-for="e in detail.events" :key="e.id" class="fc-row"><div><strong>{{e.title||e.slug}}</strong><p>{{e.slug}} · {{e.tier_guests||'—'}} guests</p></div><span class="fc-tag">{{e.status}}<template v-if="e.paid_via !== undefined"> · {{e.paid_via||'—'}}</template></span></article>
  <h3>Redeemed promotional codes</h3><p v-if="!detail.promotions.length">No redemptions.</p><article v-for="(r,i) in detail.promotions" :key="i" class="fc-row"><div><strong>{{r.code || 'Complimentary redemption'}}</strong><p>{{r.title||'Event'}} · {{r.tier_guests||'—'}} guests</p></div><span>{{date(r.redeemed_at)}}</span></article>
  <p class="ac-small">Showing up to 100 most recent owned events and redemptions each.</p>
 </template>
 <p class="ac-small fc-note">Read-only records. Spending excludes sandbox checkouts, fees, refunds and unrecorded renewals. Subscription and event status reflect local database records.</p>
</section>
</template>
<style scoped>
.fc-panel{padding:24px;margin:24px 0;overflow-wrap:anywhere}.fc-head,.fc-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.fc-search{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin:24px 0}.fc-search label{flex:1 1 220px}.fc-row{padding:16px 0;border-top:1px solid #e4dfeb}.fc-identity{flex:1 1 200px;min-width:0}.fc-row p{margin:5px 0;font-size:13px;color:#5f5b56}.fc-tag{display:inline-block;border-radius:20px;background:#eee7ff;color:#5125b5;padding:5px 10px;font-size:12px;font-weight:600}.fc-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px;margin:24px 0}.fc-facts div{padding:16px;background:#f8f5ff;border-radius:12px}.fc-facts dt{font-size:13px;color:#5f5b56}.fc-facts dd{margin:8px 0 0;font-weight:700}.fc-pages{margin:16px 0}.fc-note{margin-top:20px}.fc-panel h3{margin:24px 0 12px}
</style>
