<script setup>
import {ref,onMounted} from 'vue'
import {apiRequest} from '@/composables/api.js'
const staff=ref(null)
onMounted(async()=>{try{staff.value=(await apiRequest('/api/account/staff-benefits')).staff}catch(err){console.error("[Staff Pass]",err);staff.value=null}})
</script>
<template><section v-if="staff" class="ac-card staff-pass"><p class="ac-kicker">STAFF PASS</p><h2 class="ac-h2">Your staff benefits are active</h2><p>{{staff.unlimited?'Unlimited complimentary events':staff.remaining+' of '+staff.annual+' complimentary events remaining'}}</p><p>Up to {{staff.maxGuests}} guests · {{staff.used}} used this allowance year.</p><p v-if="staff.discountPercent">{{staff.discountPercent}}% discount on additional paid events.</p><p class="ac-small">Annual reset: {{staff.renewsOn}} (UTC)</p></section></template>
<style scoped>.staff-pass{background:#f0eaff;padding:24px;margin:24px 0;display:grid;gap:12px}.staff-pass p{margin:0}</style>
