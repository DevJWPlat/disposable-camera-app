<script setup>
import {ref,onMounted} from 'vue'
import {apiRequest} from '@/composables/api.js'
import './founder-fields.css'
const form=ref(null),busy=ref(false),error=ref(''),message=ref(''),updated=ref(null)
const fields=[['name','Business name','text',120],['email','Customer support email','email',254],['website','Website','url',500],['phone','Contact number (optional)','tel',50],['instagram','Instagram profile URL','url',500],['facebook','Facebook page URL','url',500]]
async function run(save=false){
 if(busy.value)return;busy.value=true;error.value='';message.value=''
 try{const r=await apiRequest('/api/account/founder/settings/business',save?{method:'POST',body:JSON.stringify(form.value)}:{});form.value=r.profile;updated.value=r.updatedAt;if(save)message.value='Business information saved.'}catch(e){error.value=e.message}finally{busy.value=false}
}
onMounted(()=>run())
</script>
<template>
<section class="bp-panel"><p class="ac-kicker">FOUNDER · BUSINESS INFORMATION</p><h2 class="ac-h2">Business profile</h2><p class="ac-small">Local development only. Saved details are not yet used by emails, invoices or public pages.</p><p v-if="error" role="alert" class="ac-error">{{error}}</p><p v-if="message" role="status">{{message}}</p><p v-if="busy" role="status">{{form?'Saving…':'Loading…'}}</p><form v-if="form" class="bp-form" @submit.prevent="run(true)"><label v-for="[key,label,type,max] in fields" :key="key" class="odc-field"><span class="odc-field__label">{{label}}</span><input v-model="form[key]" class="odc-input" :type="type" :maxlength="max" :required="key==='name'" :disabled="busy"/></label><label class="odc-field bp-wide"><span class="odc-field__label">Business address</span><textarea v-model="form.address" class="odc-input" rows="4" maxlength="1000" :disabled="busy"/></label><div class="bp-wide"><button class="ac-btn ac-btn--primary" :disabled="busy">Save business information</button><p v-if="updated" class="ac-small">Last saved: {{new Date(updated).toLocaleString('en-GB')}}</p></div></form><button v-if="!form&&!busy" type="button" class="ac-btn ac-btn--ghost" @click="run()">Retry</button></section>
</template>
<style scoped>
.bp-panel{margin:20px 0;padding:clamp(16px,3vw,28px);border:1px solid #e4dfeb;border-radius:16px;display:grid;gap:16px}.bp-panel p,.bp-panel h2{margin:0}.bp-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:20px}.bp-wide{grid-column:1/-1}.bp-wide p{margin-top:12px}.bp-form textarea{width:100%;resize:vertical}
</style>
