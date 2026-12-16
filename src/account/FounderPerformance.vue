<script setup>
import {computed} from 'vue'
const props=defineProps({performance:{type:Object,required:true}})
const packageName=v=>v==null?'Unknown package':`${v} guests`
const themeName=v=>({'classic-editorial':'Classic Editorial','soft-film':'Soft Film','after-dark':'After Dark'}[v]||String(v||'Unknown theme').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase()))
const groups=computed(()=>[
 {title:'Guest package popularity',note:'Events created in this period · current live status',rows:props.performance.packages.map(r=>({label:packageName(r.package),count:r.created,detail:`${r.live} currently live`}))},
 {title:'Camera theme popularity',note:'Events created in this period · current theme and live status',rows:props.performance.themes.map(r=>({label:themeName(r.theme),count:r.created,detail:`${r.live} currently live`}))},
 {title:'Promotional redemptions by package',note:'Redemptions recorded during this period',rows:props.performance.promoPackages.map(r=>({label:packageName(r.package),count:r.total}))},
 {title:'Complimentary staff events by package',note:'Staff Pass redemptions recorded during this period',rows:props.performance.staffPackages.map(r=>({label:packageName(r.package),count:r.total}))}
])
const width=(r,rows)=>100*r.count/Math.max(1,...rows.map(x=>x.count))+'%'
</script>
<template>
<section class="fp-panel"><div><p class="ac-kicker">PERFORMANCE BREAKDOWN</p><h2 class="ac-h2">Packages, themes &amp; benefits</h2><p class="ac-lead">Understand which cameras customers choose and how complimentary benefits are used.</p></div>
<div class="fp-grid"><article class="fp-card"><span>Promotional redemptions</span><strong>{{performance.promoTotal}}</strong></article><article class="fp-card"><span>Complimentary staff events</span><strong>{{performance.staffTotal}}</strong></article></div>
<div class="fp-grid"><article v-for="g in groups" :key="g.title" class="fp-card"><h3>{{g.title}}</h3><p class="ac-small">{{g.note}}</p><p v-if="!g.rows.length">No recorded activity in this period.</p><div v-for="(r,i) in g.rows" :key="i" class="fp-row"><div class="fp-head"><span>{{r.label}}</span><b>{{r.count}}</b></div><div class="fp-track" aria-hidden="true"><div :style="{width:width(r,g.rows)}" /></div><small v-if="r.detail">{{r.detail}}</small></div></article></div>
<p class="fp-note">Package and theme counts include demos and test events. Redemptions are counted separately by redemption date, not event creation date. Historical staff discount savings are not available from these records; no estimated savings are included.</p></section>
</template>
<style scoped>
.fp-panel{display:grid;gap:20px;border-top:1px solid #e4dfeb;padding-top:24px}.fp-panel h2,.fp-panel h3,.fp-panel p{margin:0}.fp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}.fp-card{border:1px solid #e4dfeb;border-radius:16px;padding:20px;display:grid;align-content:start;gap:12px;min-width:0}.fp-card strong{font-size:28px;color:#5125b5}.fp-row{display:grid;gap:6px}.fp-head{display:flex;justify-content:space-between;gap:12px;overflow-wrap:anywhere}.fp-track{height:8px;background:#eee7ff;border-radius:10px;overflow:hidden}.fp-track div{height:100%;background:#7437ff;border-radius:10px}.fp-note{background:#f4efff;color:#5125b5;padding:14px;border-radius:12px;font-size:14px}
</style>
