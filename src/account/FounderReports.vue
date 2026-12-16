<script setup>
import {ref,onMounted,computed} from 'vue'
import {apiRequest} from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import AcReportDate from './AcReportDate.vue'
import { saveBlob } from '@/composables/api.js'
import FounderPerformance from './FounderPerformance.vue'
import './founder-fields.css'
const range=ref('30'),data=ref(null),busy=ref(false),error=ref('')
const from=ref(''),to=ref(''),fromValid=ref(true),toValid=ref(true),applied=ref(null)
const options=[['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days'],['month','This month'],['lastmonth','Last month'],['year','This calendar year'],['tax','Current UK tax year'],['all','All time'],['custom','Custom date range']].map(([value,label])=>({value,label}))
const money=v=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format((Number(v)||0)/100)
const stats=computed(()=>data.value?[[ 'New customer accounts',data.value.customers.customers],['Events created',data.value.events.created],['Currently draft',data.value.events.drafts],['Currently live',data.value.events.live],...(data.value.financial? [['Recorded live checkout revenue',money(data.value.financial.summary.gross)],['Live event checkouts',data.value.financial.summary.event_checkouts],['Live pass checkouts',data.value.financial.summary.pass_checkouts]]:[])]:[])
const series=computed(()=>data.value?[{title:'Customer registrations',rows:data.value.customerSeries.map(r=>({period:r.period,value:r.count,label:String(r.count)}))},{title:'Events created',rows:data.value.eventSeries.map(r=>({period:r.period,value:r.count,label:String(r.count)}))},...(data.value.financial?[{title:'Recorded live checkout revenue',rows:data.value.financial.series.map(r=>({period:r.period,value:r.events+r.passes+r.other,label:money(r.events+r.passes+r.other),detail:`Events ${money(r.events)} · Passes ${money(r.passes)} · Other ${money(r.other)}`}))}]:[])]:[])
const width=(r,rows)=>Math.max(0,r.value)/Math.max(1,...rows.map(x=>x.value))*100+'%'
async function load(){if(busy.value)return;if(range.value==='custom'&&(!fromValid.value||!toValid.value||!from.value||!to.value||from.value>to.value)){error.value='Choose a complete and valid date range.';return}busy.value=true;error.value='';data.value=null;try{const params={range:range.value,...(range.value==='custom'?{from:from.value,to:to.value}:{})};data.value=await apiRequest('/api/account/founder/reports?'+new URLSearchParams(params));applied.value=params}catch(e){error.value=e.message}finally{busy.value=false}}
// Export only data already authorised and returned by the reports endpoint.
function csvCell(v){
 let s=String(v??'')
 if(typeof v!=='number'&&/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s
 return '"'+s.replace(/"/g,'""')+'"'
}
function exportReport(kind){
 const d=data.value;if(!d||!applied.value)return
 let rows=[]
 const perf=d.performance
 if(kind==='summary')rows=[['Metric','Value'],...stats.value,...(perf?[['Promotional redemptions',perf.promoTotal],['Complimentary staff events',perf.staffTotal]]:[])]
 if(kind==='revenue'&&d.financial)rows=[['Period','Event GBP','Pass GBP','Other GBP'],...d.financial.series.map(r=>[r.period,r.events/100,r.passes/100,r.other/100])]
 if(kind==='customers')rows=[['Period','New accounts'],...d.customerSeries.map(r=>[r.period,r.count])]
 if(kind==='events'&&perf)rows=[['Breakdown','Value','Created','Currently live'],...perf.packages.map(r=>['Package',r.package,r.created,r.live]),...perf.themes.map(r=>['Theme',r.theme,r.created,r.live])]
 if(kind==='promotions'&&perf)rows=[['Guest package','Redemptions'],...perf.promoPackages.map(r=>[r.package,r.total])]
 if(kind==='staff'&&perf)rows=[['Guest package','Redemptions'],...perf.staffPackages.map(r=>[r.package,r.total])]
 if(!rows.length)return
 const first=d.since?.slice(0,10)||'all-time',last=d.checkedAt.slice(0,10)
 const meta=[['Report',kind],['From UTC',first],['To UTC',last],['Note','Recorded aggregate data; charts limited to 120 recorded periods; live checkout revenue excludes recurring invoices, fees and refunds.'],[]]
 const csv=[...meta,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')
 saveBlob(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),`odc-${kind}-${first}-${last}.csv`)
}
onMounted(load)
</script>
<template>
<section class="ac-card fr-panel"><p class="ac-kicker">FOUNDER · REPORTS</p><h2 class="ac-h2">Business performance</h2><p class="ac-lead">Review customer growth, event activity and recorded checkout revenue.</p>
<form class="fr-actions" @submit.prevent="load"><AcListbox v-model="range" :options="options" label="Reporting period" :disabled="busy"/><div v-if="range==='custom'" class="fr-dates"><AcReportDate v-model="from" label="From (UTC)" :disabled="busy" @validity="fromValid=$event"/><AcReportDate v-model="to" label="To (UTC)" :disabled="busy" @validity="toValid=$event"/></div><button class="ac-btn ac-btn--primary" :disabled="busy || (range==='custom' && (!fromValid || !toValid || !from || !to || from>to))">{{busy?'Loading…':'Apply period'}}</button></form>
<p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="busy" role="status">Loading reports…</p>
<template v-if="data"><p class="ac-small">UTC reporting dates · {{data.since?data.since.slice(0,10):'All time'}} to {{data.checkedAt.slice(0,10)}}</p>
<div class="fr-grid"><article v-for="s in stats" :key="s[0]" class="fr-stat"><span>{{s[0]}}</span><strong>{{s[1]}}</strong></article></div>
<p class="fr-note">Customer counts exclude lifetime founder accounts but may include staff and test accounts. Event counts include all recorded events, including demos. Draft and live counts reflect current status of events created in this period, not historical conversion.</p>
<p v-if="data.financial" class="fr-note">Revenue includes recorded live Stripe checkout payments only, before fees or refunds; recurring invoices are not included. {{data.financial.summary.sandbox}} sandbox payment records excluded. Figures are not reconciled accounting totals.</p><p v-else class="ac-small">Financial information requires revenue permission.</p>
<article v-for="s in series" :key="s.title" class="fr-stat"><h3>{{s.title}}</h3><p class="ac-small">{{data.bucket==='month'?'Monthly':'Daily'}} · Up to 120 recorded periods; empty periods omitted.</p><p v-if="!s.rows.length">No recorded activity in this period.</p><div v-for="r in s.rows" :key="r.period" class="fr-bar-row"><div class="fr-bar-head"><span>{{r.period}}</span><b>{{r.label}}</b></div><div class="fr-track"><div :style="{width:width(r,s.rows)}"/></div><small v-if="r.detail">{{r.detail}}</small></div></article>
<article class="fr-stat"><h3>Download reports</h3><p class="ac-small">CSV summaries for the applied reporting period. No individual customer records are exported.</p><div class="fr-actions"><button v-for="item in [['summary','Business summary'],...(data.financial?[['revenue','Revenue']]:[]),['customers','Customer growth'],['events','Event breakdown'],['promotions','Promotional usage'],['staff','Staff usage']]" :key="item[0]" class="ac-btn ac-btn--ghost" type="button" @click="exportReport(item[0])">Download {{item[1]}}</button></div></article>
<FounderPerformance v-if="data.performance" :performance="data.performance" />
</template></section>
</template>
<style scoped>
.fr-panel{padding:clamp(16px,3vw,32px);margin:24px 0;display:grid;gap:20px}.fr-panel h2,.fr-panel h3,.fr-panel p{margin:0}.fr-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:end}.fr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:14px}.fr-stat{border:1px solid #e4dfeb;border-radius:16px;padding:20px;display:grid;gap:12px}.fr-stat strong{font-size:28px;color:#5125b5}.fr-note{background:#f4efff;color:#5125b5;padding:14px;border-radius:12px;font-size:14px}.fr-bar-row{display:grid;gap:6px}.fr-bar-head{display:flex;justify-content:space-between;gap:12px}.fr-track{height:8px;background:#eee7ff;border-radius:10px;overflow:hidden}.fr-track div{height:100%;background:#7437ff;border-radius:10px}
.fr-dates{display:grid;gap:16px;width:100%;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
</style>
