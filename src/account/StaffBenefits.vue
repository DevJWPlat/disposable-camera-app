<script setup>
import { ref, onMounted } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import AcDateDropdowns from './AcDateDropdowns.vue'
const expiryValid = ref(true)
import './founder-fields.css'
const props=defineProps({member:{type:Object,required:true}})
const emit=defineEmits(['close','saved'])
const busy=ref(true), ready=ref(false), error=ref(''), used=ref(0)
const form=ref({enabled:false,unlimited:false,annual_events:5,max_guests:100,discount_percent:0,expiresOn:''})
const tiers=[25,50,100,175,250].map(n=>({value:String(n),label:n+' guests'}))
const discounts=[0,10,15,20,25,50,75].map(n=>({value:String(n),label:n?n+'%':'No discount'}))
onMounted(async()=>{try{const d=await apiRequest('/api/account/founder/team/benefits');const r=d.benefits.find(r=>r.email===props.member.email);if(r)used.value=Number(r.used||0);if(r)form.value={enabled:!!r.enabled,unlimited:!!r.unlimited,annual_events:r.annual_events,max_guests:r.max_guests,discount_percent:r.discount_percent,expiresOn:r.expires_at?.slice(0,10)||''};ready.value=true}catch(e){error.value=e.message}finally{busy.value=false}})
async function save(){if(busy.value||!ready.value)return;if(form.value.enabled&&!expiryValid.value){error.value="Complete the expiry date or clear it.";return;}busy.value=true;error.value='';try{await apiRequest('/api/account/founder/team/benefits',{method:'POST',body:JSON.stringify({...form.value,email:props.member.email,annual_events:Number(form.value.annual_events)})});emit('saved')}catch(e){error.value=e.message}finally{busy.value=false}}
</script>
<template>
 <section class="sb-panel" aria-label="Staff benefits">
  <div class="sb-heading"><div><p class="ac-kicker">PERSONAL EVENT BENEFITS</p><h3 class="ac-h2">{{member.display_name||member.email}}</h3><p class="ac-small">Configure benefits separately from management permissions.</p></div><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="emit('close')">Close</button></div>
  <p class="sb-notice">Complimentary allowances and additional-event discounts are available when staff benefits are enabled.</p>
  <p v-if="error" role="alert" class="ac-error">{{error}}</p><p v-if="busy" role="status">Loading or saving benefits…</p>
  <p v-if="ready" class="ac-small">{{used}} complimentary events used this allowance year.</p>
  <form v-if="ready" class="sb-form" @submit.prevent="save">
   <label class="sb-check"><input type="checkbox" v-model="form.enabled" :disabled="busy" /> Enable staff benefits</label>
   <template v-if="form.enabled">
    <label class="sb-check"><input type="checkbox" v-model="form.unlimited" :disabled="busy" /> Unlimited complimentary events</label>
    <div class="sb-grid">
     <label v-if="!form.unlimited" class="odc-field"><span class="odc-field__label">Free events per year</span><input class="odc-input" type="number" min="0" max="1000" step="1" required v-model.number="form.annual_events" :disabled="busy" /></label>
     <AcListbox label="Maximum complimentary guest package" :model-value="String(form.max_guests)" :options="tiers" :disabled="busy" @update:model-value="form.max_guests=Number($event)" />
     <AcListbox label="Discount on additional events" :model-value="String(form.discount_percent)" :options="discounts" :disabled="busy" @update:model-value="form.discount_percent=Number($event)" />
     <AcDateDropdowns v-model="form.expiresOn" label="Expiry date (optional, UTC)" :disabled="busy" @validity="expiryValid = $event" />
    </div>
    <div class="sb-notice"><strong>{{form.unlimited?'Unlimited complimentary events':form.annual_events+' complimentary events per year'}}</strong><p>Up to {{form.max_guests}} guests · {{form.discount_percent}}% additional-event discount · {{!expiryValid?'Complete expiry date':form.expiresOn||'No expiry'}}</p></div>
   </template>
   <div class="sb-actions"><button type="button" class="ac-btn ac-btn--ghost" :disabled="busy" @click="emit('close')">Cancel</button><button class="ac-btn ac-btn--primary" :disabled="busy || (form.enabled && !expiryValid)">Save benefits</button></div>
  </form>
 </section>
</template>
<style scoped>
.sb-panel{border:1px solid #e4dfeb;border-radius:18px;padding:clamp(18px,3vw,32px);margin:28px 0;display:grid;gap:20px}.sb-heading,.sb-actions{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap}.sb-form{display:grid;gap:22px}.sb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:20px}.sb-notice{padding:16px;border-radius:12px;background:#f8f5ff;color:#5125b5;font-size:14px;line-height:1.5}.sb-notice p{margin:8px 0 0}.sb-check{display:flex;align-items:center;gap:12px;cursor:pointer}.sb-check input{appearance:none;width:22px;height:22px;border:1px solid #9a90aa;border-radius:6px;background:white;display:grid;place-content:center;flex-shrink:0;margin:0}.sb-check input:checked{background:#7437ff;border-color:#7437ff}.sb-check input:checked::after{content:'';width:9px;height:5px;border-left:2px solid white;border-bottom:2px solid white;transform:rotate(-45deg)}.sb-check input:focus-visible{outline:3px solid #bda5ff;outline-offset:2px}
</style>
