<script setup>
import {ref,onMounted,computed} from 'vue'
import AcListbox from './AcListbox.vue'
import {apiRequest} from '@/composables/api.js'
import './founder-fields.css'
const form=ref(null),busy=ref(false),error=ref(''),message=ref('')
const options=a=>a.map(([value,label])=>({value:String(value),label}))
const themes=options([['','Let customer choose'],['classic-editorial','Classic Editorial'],['soft-film','Soft Film'],['after-dark','After Dark']])
const packages=options([25,50,100,175,250].map(n=>[n,n+' guests']))
const days=options(Array.from({length:8},(_,i)=>[i,i===0?'Event day':i===1?'Following day':i+' days after event']))
const times=options(Array.from({length:48},(_,i)=>{const t=String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00');return [t,t]}))
async function run(save=false){if(busy.value)return;busy.value=true;error.value='';message.value='';try{const r=await apiRequest('/api/account/founder/settings/event-defaults',save?{method:'POST',body:JSON.stringify({...form.value,tierGuests:Number(form.value.tierGuests),unlockDays:Number(form.value.unlockDays)})}:{});form.value={...r.defaults,tierGuests:String(r.defaults.tierGuests),unlockDays:String(r.defaults.unlockDays)};if(save)message.value='Event defaults saved.'}catch(e){error.value=e.message}finally{busy.value=false}}
onMounted(()=>run())
</script>
<template><section class="ed-panel"><h3>Event defaults</h3><p class="ac-small">Local test only. Applies to new events; existing events are not changed. Gallery opening uses the customer's device time zone.</p><p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="message" role="status">{{message}}</p><form v-if="form" class="ed-form" @submit.prevent="run(true)"><AcListbox v-model="form.theme" :options="themes" label="Default camera theme" :disabled="busy"/><AcListbox v-model="form.tierGuests" :options="packages" label="Default guest package" :disabled="busy"/><AcListbox v-model="form.unlockDays" :options="days" label="Gallery opens" :disabled="busy"/><AcListbox v-model="form.unlockTime" :options="times" label="Opening time" :disabled="busy"/><button class="ac-btn ac-btn--primary" :disabled="busy">{{busy?'Saving…':'Save event defaults'}}</button></form><button v-else-if="!busy" type="button" class="ac-btn ac-btn--ghost" @click="run()">Retry</button></section></template>
<style scoped>.ed-panel,.ed-form{display:grid;gap:16px}.ed-panel{padding:20px;border:1px solid #e4dfeb;border-radius:16px}.ed-form{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}.ed-form button{justify-self:start;grid-column:1/-1}</style>
