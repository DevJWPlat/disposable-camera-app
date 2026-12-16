<script setup>
import { computed, onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import './founder-fields.css'
const props=defineProps({canViewRevenue:{type:Boolean,default:false},canViewOwners:{type:Boolean,default:false}})
const query=ref(''), applied=ref(''), state=ref('all'), payment=ref('all')
const rows=ref([]), totals=ref([]), total=ref(0), page=ref(1), busy=ref(false), error=ref(''), detail=ref(null)
const states=[{value:'all',label:'All statuses'},{value:'live',label:'Live'},{value:'draft',label:'Draft'},{value:'closed',label:'Closed / inactive'}]
const methods=[{value:'all',label:'All payment methods'},{value:'card',label:'Card'},{value:'pass',label:'Pass'},{value:'promo',label:'Complimentary'},{value:'staff',label:'Staff Pass'},{value:'founder',label:'Founder (recorded)'},{value:'manual',label:'Manual'},{value:'none',label:'Not recorded'}]
const count=s=>totals.value.find(t=>t.state===s)?.total||0
const cards=computed(()=>[['All events',totals.value.reduce((n,t)=>n+Number(t.total),0)],['Live',count('live')],['Drafts',count('draft')],['Closed / inactive',count('closed')]])
const method=v=>methods.find(m=>m.value===(v||'none'))?.label||v
const date=v=>{if(!v)return 'Not recorded';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleDateString('en-GB',{timeZone:'Europe/London'})}
const timestamp=v=>{if(!v)return 'Not recorded';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('en-GB',{timeZone:'Europe/London'})}
async function load(p=1){
 if(busy.value)return
 busy.value=true;error.value='';detail.value=null
 try{
 const d=await apiRequest('/api/account/founder/events?'+new URLSearchParams({q:applied.value,status:state.value,payment:props.canViewRevenue?payment.value:'all',page:String(p)}))
 rows.value=d.events;total.value=d.total;totals.value=d.totals;page.value=d.page
 }catch(e){rows.value=[];total.value=0;totals.value=[];error.value=e.message}
 finally{busy.value=false}
}
function search(){applied.value=query.value.trim();load(1)}
function clear(){query.value='';state.value='all';payment.value='all';search()}
async function open(e){
 if(busy.value)return
 busy.value=true;error.value=''
 try{detail.value=(await apiRequest('/api/account/founder/event?'+new URLSearchParams({id:e.id}))).event}
 catch(e){error.value=e.message}
 finally{busy.value=false}
}
onMounted(()=>load())
</script>
<template>
<section class="ac-card fe-panel">
 <div class="fe-head"><div><p class="ac-kicker">FOUNDER · EVENTS</p><h2 class="ac-h2">All events</h2><p class="ac-lead">Review cameras across your platform.</p></div><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="detail ? open(detail) : load(page)">Refresh</button></div>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="busy" role="status">Loading events…</p>
 <template v-if="!detail">
 <div class="fe-grid"><div v-for="c in cards" :key="c[0]" class="fe-stat"><span>{{c[0]}}</span><strong>{{c[1]}}</strong></div></div>
 <form class="fe-search" @submit.prevent="search">
 <label class="odc-field"><span class="odc-field__label">Search events</span><input v-model="query" class="odc-input" maxlength="254" :placeholder="canViewOwners ? 'Event name, slug or owner email' : 'Event name or slug'" :disabled="busy" /></label>
 <AcListbox v-model="state" label="Status" :options="states" :disabled="busy" @update:model-value="search" />
 <AcListbox v-if="canViewRevenue" v-model="payment" label="Payment" :options="methods" :disabled="busy" @update:model-value="search" />
 <button class="ac-btn ac-btn--primary" :disabled="busy">Search</button><button type="button" class="ac-btn ac-btn--ghost" :disabled="busy" @click="clear">Clear</button>
 </form>
 <p class="ac-small">{{total}} matching events</p>
 <p v-if="!busy && !rows.length">No events found.</p>
 <div class="fe-events"><article v-for="e in rows" :key="e.id" class="fe-event">
 <div class="fe-head"><h3>{{e.title||e.slug}}</h3><span class="fe-tag">{{e.display_status}}</span></div>
 <p v-if="canViewOwners" class="ac-small">{{e.owners||'No customer owner recorded'}}</p>
 <p>{{e.tier_guests||'—'}} guests · {{e.photo_count}} photos</p><p class="ac-small">{{date(e.event_date)}}<template v-if="e.paid_via !== undefined"> · {{method(e.paid_via)}}</template></p>
 <button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="open(e)">View event →</button>
 </article></div>
 <div class="fe-head fe-pages"><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy||page<=1" @click="load(page-1)">Previous</button><span>Page {{page}} of {{Math.max(1,Math.ceil(total/25))}}</span><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy||page*25>=total" @click="load(page+1)">Next</button></div>
 </template>
 <template v-else>
 <button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="detail=null;error=''">← Back to events</button>
 <h3>{{detail.title||detail.slug}}</h3><p class="ac-small">{{detail.slug}}</p><span class="fe-tag">{{detail.display_status}}</span>
 <dl class="fe-grid"><div v-for="fact in [...(canViewOwners ? [['Owner',detail.owners||'Not recorded']] : []),['Event date',date(detail.event_date)],['Theme',detail.theme],['Guest package',detail.tier_guests||'Not recorded'],['Shots per guest',detail.max_shots],['Stored photo records',detail.photo_count],...(detail.paid_via !== undefined ? [['Payment method',method(detail.paid_via)],['Activation / payment recorded',timestamp(detail.paid_at)]] : []),['Gallery unlock',timestamp(detail.gallery_unlock_at)],['Storage expiry',timestamp(detail.storage_until)],['Purged',timestamp(detail.purged_at)],['Created',timestamp(detail.created_at)]]" :key="fact[0]" class="fe-stat"><dt>{{fact[0]}}</dt><dd>{{fact[1]}}</dd></div></dl>
 </template>
 <p class="ac-small fe-note">Read-only database records, including bespoke and demo events. Live means marked live and active, not a real-time camera health check. Closed includes inactive and purged records. Photo counts are database records, not verified R2 files. Payment labels reflect recorded methods; founder activations may be recorded as pass.</p>
</section>
</template>
<style scoped>
.fe-panel{padding:24px;margin:24px 0;overflow-wrap:anywhere}.fe-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.fe-grid,.fe-events{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px;margin:22px 0}.fe-stat{display:grid;gap:8px;background:#f8f5ff;border-radius:14px;padding:16px}.fe-stat span,.fe-stat dt{font-size:13px;color:#5f5b56}.fe-stat strong{font-size:28px}.fe-stat dd{margin:0;font-weight:600}.fe-search{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin:24px 0}.fe-search> :deep(.odc-field){flex:1 1 190px}.fe-event{border:1px solid #e4dfeb;border-radius:18px;padding:18px;display:grid;align-content:start;gap:10px}.fe-event h3,.fe-event p{margin:0}.fe-event button{justify-self:start}.fe-tag{background:#eee7ff;color:#5125b5;border-radius:20px;padding:5px 10px;font-size:12px;font-weight:600}.fe-pages,.fe-note{margin-top:20px}@media(max-width:600px){.fe-panel{padding:16px}}
</style>
