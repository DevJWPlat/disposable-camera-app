<script setup>
import { onMounted, reactive, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import AcDateDropdowns from './AcDateDropdowns.vue'
const expiryValid = ref(true)
import './founder-fields.css'
const form=reactive({code:'',maxGuests:100,maxUses:'1',email:'',expiresOn:''})
const tiers=[25,50,100,175,250].map(value=>({value,label:value+' guests'}))
const redemptions=ref([])
const codes=ref([]), busy=ref(false), error=ref(''), message=ref(''), confirmCode=ref('')
function generate(){form.code='ODC-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()}
async function refresh(){const data=await apiRequest('/api/account/founder/promotions');codes.value=data.codes;redemptions.value=data.redemptions || []}
async function run(fn){if(busy.value)return;busy.value=true;error.value='';message.value='';try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
function create(){if(!expiryValid.value){error.value="Complete the expiry date or clear it.";return;}run(async()=>{await apiRequest('/api/account/founder/promotions',{method:'POST',body:JSON.stringify(form)});message.value='Code created.';form.code='';await refresh()})}
function disable(code){run(async()=>{await apiRequest('/api/account/founder/promotions/disable',{method:'POST',body:JSON.stringify({code})});confirmCode.value='';message.value='Code disabled.';await refresh()})}
function copy(code){run(async()=>{await navigator.clipboard.writeText(code);message.value='Code copied.'})}
onMounted(()=>run(refresh))
</script>
<template>
<section class="ac-card promo-panel">
  <p class="ac-kicker">FOUNDER · PROMOTIONS</p><h2 class="ac-h2">Complimentary event codes</h2>
  <p class="ac-lead">Create free-event offers for eligible customers. Codes cover the selected guest package up to the maximum.</p>
  <form class="promo-form" @submit.prevent="create">
    <label class="odc-field"><span class="odc-field__label">Code</span><input class="odc-input" v-model.trim="form.code" required maxlength="40" placeholder="ODC-GIFT" :disabled="busy" /></label>
    <button type="button" class="ac-btn ac-btn--ghost" @click="generate" :disabled="busy">Generate code</button>
    <AcListbox v-model="form.maxGuests" label="Maximum guest package" :options="tiers" :disabled="busy" />
    <label class="odc-field"><span class="odc-field__label">Maximum uses</span><input class="odc-input" inputmode="numeric" pattern="[0-9]+" v-model="form.maxUses" required :disabled="busy" /></label>
    <label class="odc-field"><span class="odc-field__label">Customer email (optional)</span><input class="odc-input" type="email" v-model.trim="form.email" :disabled="busy" /></label>
    <AcDateDropdowns v-model="form.expiresOn" label="Expiry (optional, end of day UTC)" :disabled="busy" @validity="expiryValid = $event" />
    <button class="ac-btn ac-btn--primary" :disabled="busy || !expiryValid">Create code</button>
  </form>
  <p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="message" role="status">{{message}}</p>
  <h3>Created codes</h3><p v-if="!codes.length && !busy">No codes yet.</p>
  <article v-for="c in codes" :key="c.code" class="promo-row">
    <div><strong>{{c.code}}</strong><p>{{c.max_guests}} guests · {{c.used}} / {{c.max_uses}} used · {{c.disabled?'Disabled':c.expires_at && Date.parse(c.expires_at)<=Date.now()?'Expired':'Enabled'}}</p><p>{{c.email || 'Any customer'}} · {{c.expires_at?.slice(0,10) || 'No expiry'}}</p></div>
    <div class="promo-actions"><button class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="copy(c.code)">Copy</button><button v-if="!c.disabled && confirmCode!==c.code" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="confirmCode=c.code">Disable</button><template v-if="confirmCode===c.code"><button class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="disable(c.code)">Confirm disable</button><button class="ac-btn ac-btn--ghost ac-btn--small" @click="confirmCode=''">Cancel</button></template></div>
  </article><p class="ac-small">Showing up to 200 most recent codes.</p>
  <h3>Redemption history</h3><p v-if="!redemptions.length && !busy">No codes redeemed yet.</p>
  <article v-for="r in redemptions" :key="r.event_id" class="promo-row"><div><strong>{{r.code}} · {{r.title || 'Event '+r.event_id}}</strong><p>{{r.email || 'Account unavailable'}} · {{r.tier_guests || 'Unknown'}} guests</p><p>{{new Date(r.redeemed_at).toLocaleString('en-GB')}}</p></div></article>
  <p class="ac-small">Showing up to 200 most recent redemptions.</p>
</section>
</template>
<style scoped>
.promo-panel{padding:24px;margin:24px 0}.promo-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:16px;align-items:end;margin:24px 0}.promo-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;padding:16px 0;border-top:1px solid #e4dfeb;overflow-wrap:anywhere}.promo-row p{margin:5px 0;font-size:13px;color:#5f5b56}.promo-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
</style>
