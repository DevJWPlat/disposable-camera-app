<script setup>
import {ref,onMounted} from 'vue'
import BusinessProfile from './BusinessProfile.vue'
import EventDefaults from './EventDefaults.vue'
const showDefaults=ref(false)
const showBusiness=ref(false)
import {apiRequest} from '@/composables/api.js'
const data=ref(null),busy=ref(false),error=ref('')
const money=p=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(p/100)
async function load(){if(busy.value)return;busy.value=true;error.value='';data.value=null;try{data.value=await apiRequest('/api/account/founder/settings')}catch(e){error.value=e.message}finally{busy.value=false}}
onMounted(load)
</script>
<template>
<section class="ac-card fs-panel">
 <header><p class="ac-kicker">FOUNDER · SETTINGS</p><h2 class="ac-h2">Business settings</h2><p class="ac-lead">Review the configuration of your local platform.</p></header>
 <p class="ac-note">Local development preview · pricing and platform configuration are read-only. These settings do not change customer prices, existing events or production configuration.</p>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="busy" role="status">Loading settings…</p>
 <template v-if="data">
 <article class="fs-card"><h3>Pricing and packages</h3><div v-for="tier in data.tiers" :key="tier.guests" class="fs-row"><span>{{tier.guests}} guests</span><strong>{{money(tier.pence)}}</strong></div><div class="fs-row"><span>Yearly pass</span><strong>{{money(data.pass.pence)}}</strong></div><div class="fs-row"><span>Standard annual event allowance</span><strong>{{data.pass.eventLimit}}</strong></div><div class="fs-row"><span>Included guest package</span><strong>{{data.pass.maxGuests}} guests</strong></div></article>
 <article class="fs-card"><h3>Event defaults</h3><div class="fs-row"><span>Draft preview photographs</span><strong>{{data.previewShots}}</strong></div><p class="ac-small">Configure the initial theme, guest package and gallery opening time for new events.</p><button type="button" class="ac-btn ac-btn--primary" @click="showDefaults=!showDefaults">{{showDefaults?'Close event defaults':'Edit event defaults'}}</button><EventDefaults v-if="showDefaults" /></article>
 <article class="fs-card"><h3>Platform configuration</h3><div class="fs-row"><span>Stripe environment</span><strong>{{data.platform.stripeMode}}</strong></div><div class="fs-row"><span>Staff access</span><strong>{{data.platform.staffAccess?'Enabled':'Disabled'}}</strong></div><div class="fs-row"><span>Automatic photo deletion</span><strong>{{data.platform.storageDeletion?'Enabled':'Disabled'}}</strong></div><div class="fs-row"><span>D1 binding</span><strong>{{data.platform.databaseBound?'Present':'Missing'}}</strong></div><div class="fs-row"><span>Email API key</span><strong>{{data.platform.emailConfigured?'Configured':'Not configured'}}</strong></div><p class="ac-small">Configuration presence only, not a connectivity or service health check.</p></article>
 <div v-if="showBusiness"><button type="button" class="ac-btn ac-btn--ghost" @click="showBusiness=false">Back to settings</button><BusinessProfile /></div>
 <div class="fs-grid"><article class="fs-card"><h3>Business information</h3><p class="ac-small">Manage contact details and social links.</p><button type="button" class="ac-btn ac-btn--primary" @click="showBusiness=true">Edit business information</button></article><article v-for="item in ['Email templates','Platform controls','System health']" :key="item" class="fs-card"><span class="fs-tag">Coming soon</span><h3>{{item}}</h3></article></div>
 </template>
 <button type="button" class="ac-btn ac-btn--ghost" :disabled="busy" @click="load">Refresh settings</button>
</section>
</template>
<style scoped>
.fs-panel{display:grid;gap:22px;padding:clamp(16px,3vw,32px);margin:24px 0}.fs-panel h2,.fs-panel h3,.fs-panel p{margin:0}.fs-panel header{display:grid;gap:10px}.fs-card{border:1px solid #e4dfeb;border-radius:16px;padding:20px;display:grid;gap:14px;min-width:0}.fs-row{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-top:1px solid #e4dfeb;padding-top:12px}.fs-row strong{color:#5125b5}.fs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px}.fs-tag{color:#6330ce;font-size:12px;font-weight:700}.fs-panel>button{justify-self:start}
</style>
