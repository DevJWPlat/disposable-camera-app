<script setup>
import {ref} from 'vue'
import {apiRequest} from '@/composables/api.js'
const result=ref(null),busy=ref(false),error=ref(''),kind=ref('subscriptions')
async function run(cursor=''){
 if(busy.value)return
 busy.value=true;error.value='';result.value=null
 try{result.value=await apiRequest('/api/account/founder/subscriptions/reconcile?'+new URLSearchParams({kind:kind.value,cursor}))}
 catch(e){error.value=e.message}finally{busy.value=false}
}
function link(id){return 'https://dashboard.stripe.com/'+(result.value.mode==='test'?'test/':'')+(kind.value==='subscriptions'?'subscriptions/':'checkout/sessions/')+encodeURIComponent(id)}
</script>
<template>
<section class="recon"><p class="ac-kicker">FOUNDER · SUBSCRIPTION HEALTH</p><h3>Stripe reconciliation</h3><p>Read-only checks against Stripe. Each page scans up to 20 records; unrelated records are skipped. No automatic repairs.</p><div class="recon-actions"><button class="ac-btn ac-btn--ghost" :disabled="busy" @click="kind='subscriptions';run()">Check subscriptions</button><button class="ac-btn ac-btn--ghost" :disabled="busy" @click="kind='payments';run()">Check checkout payments</button></div><p v-if="busy" role="status">Checking Stripe…</p><p v-if="error" class="ac-error" role="alert">{{error}}</p><template v-if="result"><p><strong>{{result.mode==='test'?'TEST':'LIVE'}} environment</strong> · {{result.kind}} · {{new Date(result.checkedAt).toLocaleString('en-GB')}}</p><div class="recon-grid"><article v-for="[label,value] in [['Checked',result.checked],['Matched',result.matched],['Issues',result.issues.length],['Skipped',result.skipped]]" :key="label"><span>{{label}}</span><strong>{{value}}</strong></article></div><p v-if="!result.issues.length">No discrepancies found in checked records on this page.</p><article v-for="issue in result.issues" :key="issue.id" class="recon-issue"><strong>{{issue.id}}</strong><p v-for="reason in issue.reasons" :key="reason">{{reason}}</p><a v-if="kind==='subscriptions'" :href="link(issue.id)" target="_blank" rel="noopener noreferrer" class="ac-btn ac-btn--ghost ac-btn--small">View in Stripe</a></article><button v-if="result.next" class="ac-btn ac-btn--primary" :disabled="busy" @click="run(result.next)">Check next 20 Stripe records</button><p v-else>End of Stripe list.</p></template></section>
</template>
<style scoped>.recon{display:grid;gap:16px;border:1px solid #e4dfeb;border-radius:16px;padding:clamp(16px,3vw,28px);overflow-wrap:anywhere}.recon h3,.recon p{margin:0}.recon-actions{display:flex;gap:12px;flex-wrap:wrap}.recon-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px}.recon-grid article,.recon-issue{border:1px solid #e4dfeb;border-radius:12px;padding:16px;display:grid;gap:10px}.recon-grid strong{font-size:26px;color:#5125b5}</style>
