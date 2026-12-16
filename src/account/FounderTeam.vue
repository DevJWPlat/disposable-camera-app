<script setup>
import { onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AcListbox from './AcListbox.vue'
import StaffBenefits from './StaffBenefits.vue'
const benefitMember=ref(null)
import './founder-fields.css'
const roles=[{value:'manager',label:'Manager'},{value:'support',label:'Customer support'},{value:'sales',label:'Sales'},{value:'custom',label:'Custom'}]
const permissions=[['overview','Business overview'],['revenue','Financial information'],['customers','Customer records'],['events','Event records'],['promotions','Promotional codes'],['subscriptions','Subscriptions'],['storage','Storage'],['reports','Reports']]
const presets={manager:['overview','customers','events','promotions','subscriptions'],support:['customers','events'],sales:['promotions'],custom:[]}
const rows=ref([]),busy=ref(false),error=ref(''),message=ref(''),form=ref(null),editing=ref(false)
function add(){benefitMember.value=null;editing.value=false;form.value={email:'',display_name:'',role:'sales',permissions:[...presets.sales],active:true}}
function edit(r){editing.value=true;form.value={email:r.email,display_name:r.display_name,role:r.role,permissions:[...r.permissions],active:!!r.active}}
function preset(v){form.value.role=v;if(v!=='custom')form.value.permissions=[...presets[v]]}
const audit=ref([]), inviteLink=ref('')
const formatTime=v=>v?new Date(v).toLocaleString('en-GB',{timeZone:'Europe/London'}):'Not recorded'
const invitationStatus=r=>!r.active?'Revoked / inactive':r.legacy_access?'Existing access':r.accepted_at?'Accepted':r.invited_at?'Invitation sent · pending':'Pending invitation'
async function refresh(){const [team,history]=await Promise.all([apiRequest('/api/account/founder/team'),apiRequest('/api/account/founder/team/audit')]);rows.value=team.team;audit.value=history.audit}
async function invite(r){if(busy.value)return;busy.value=true;error.value='';message.value='';inviteLink.value='';try{const result=await apiRequest('/api/account/founder/team/invite',{method:'POST',body:JSON.stringify({email:r.email})});inviteLink.value=result.link;message.value=result.delivery==='local-preview'?'Local preview: no email sent. Open this link as the invited account.':'Invitation submitted to email provider.';await refresh()}catch(e){error.value=e.message}finally{busy.value=false}}
async function load(){busy.value=true;error.value='';try{await refresh()}catch(e){error.value=e.message}finally{busy.value=false}}
async function save(){if(busy.value)return;busy.value=true;error.value='';message.value='';try{await apiRequest('/api/account/founder/team',{method:'POST',body:JSON.stringify(form.value)});form.value=null;message.value='Team record saved.';await refresh()}catch(e){error.value=e.message}finally{busy.value=false}}
onMounted(load)
</script>
<template>
<section class="ac-card ft-panel">
 <div class="ft-head"><div><p class="ac-kicker">FOUNDER · TEAM</p><h2 class="ac-h2">Team &amp; permissions</h2><p class="ac-lead">Manage staff roles and account access.</p></div><button class="ac-btn ac-btn--primary" type="button" :disabled="busy" @click="add">Add team member</button></div>
 <p class="ft-notice">New members must accept their invitation after signing in with their verified email. Existing staff retain access. Deactivate a record to revoke management access. Personal event benefits can be configured independently; redemption is not enabled yet.</p>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p><p v-if="message" role="status">{{message}}</p>
 <form v-if="form" class="ft-form" @submit.prevent="save">
 <h3>{{editing?'Edit team member':'Add team member'}}</h3>
 <label class="odc-field"><span class="odc-field__label">Email address</span><input class="odc-input" v-model.trim="form.email" type="email" maxlength="254" required :disabled="busy||editing" /></label>
 <label class="odc-field"><span class="odc-field__label">Name (optional)</span><input class="odc-input" v-model.trim="form.display_name" maxlength="100" :disabled="busy" /></label>
 <AcListbox :model-value="form.role" :options="roles" label="Role" :disabled="busy" @update:model-value="preset" />
 <fieldset :disabled="busy"><legend>Permissions</legend><label v-for="p in permissions" :key="p[0]" class="ft-check"><input type="checkbox" :value="p[0]" v-model="form.permissions" @change="form.role='custom'" /><span>{{p[1]}}</span></label></fieldset>
 <label class="ft-check"><input type="checkbox" v-model="form.active" :disabled="busy" /><span>Active staff access</span></label>
 <div class="ft-head"><button class="ac-btn ac-btn--ghost" type="button" :disabled="busy" @click="form=null">Cancel</button><button class="ac-btn ac-btn--primary" :disabled="busy">{{busy?'Saving…':'Save team member'}}</button></div>
 </form>
 <p v-if="busy" role="status">Loading…</p>
 <p v-if="!busy&&!rows.length">No team members yet.</p>
 <div class="ft-grid"><article v-for="r in rows" :key="r.email" class="ft-member"><span class="ft-tag">{{invitationStatus(r)}}</span><h3>{{r.display_name||r.email}}</h3><p v-if="r.display_name&&r.display_name.toLowerCase()!==r.email.toLowerCase()">{{r.email}}</p><p>{{roles.find(x=>x.value===r.role)?.label}} · {{r.permissions.length}} configured permissions</p><button class="ac-btn ac-btn--ghost ac-btn--small" type="button" :disabled="busy" @click="edit(r);benefitMember=null">Edit member</button><button type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="form=null;benefitMember=r">Staff benefits</button><p class="ac-small">Last account sign-in: {{formatTime(r.last_login_at)}}</p><button v-if="r.active && !r.legacy_access && !r.accepted_at" type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="busy" @click="invite(r)">{{r.invited_at?'Resend invitation':'Send invitation'}}</button></article></div>
 <StaffBenefits v-if="benefitMember" :key="benefitMember.email" :member="benefitMember" @close="benefitMember=null" @saved="benefitMember=null;message='Staff benefits saved.';load()" />
 <div v-if="inviteLink" class="ft-notice"><label class="odc-field"><span class="odc-field__label">Invitation page</span><input class="odc-input" :value="inviteLink" readonly @focus="$event.target.select()" /></label></div>
 <p class="ac-small">Founder access remains separate and cannot be edited here.</p>
 <h3>Administrative activity</h3><p class="ac-small">Most recent 100 actions since this update. Sign-in dates refer to the personal account, not management activity.</p>
 <p v-if="!audit.length">No recorded actions yet.</p>
 <div class="ft-grid"><article v-for="a in audit" :key="a.id" class="ft-member"><strong>{{a.action.replaceAll('.',' · ')}}</strong><p>{{a.target}}</p><p class="ac-small">{{a.actor_email||'Unknown actor'}} · {{formatTime(a.created_at)}}</p><details><summary>Change details</summary><p class="ac-small">{{a.details}}</p></details></article></div>
</section>
</template>
<style scoped>
.ft-panel{padding:24px;margin:24px 0;overflow-wrap:anywhere}.ft-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.ft-notice{background:#f8f5ff;border-radius:12px;padding:14px;color:#5125b5;font-size:14px}.ft-form{display:grid;gap:16px;border:1px solid #e4dfeb;border-radius:16px;padding:20px;margin:20px 0}.ft-form fieldset{border:1px solid #e4dfeb;border-radius:12px;padding:14px;display:grid;gap:12px}.ft-check{display:flex;align-items:center;gap:10px;cursor:pointer}.ft-check input{appearance:none;width:21px;height:21px;border:1px solid #9a90aa;border-radius:6px;display:grid;place-content:center;flex-shrink:0;margin:0;background:white}.ft-check input:checked{background:#7437ff;border-color:#7437ff}.ft-check input:checked::after{content:'';width:9px;height:5px;border-left:2px solid white;border-bottom:2px solid white;transform:rotate(-45deg)}.ft-check input:focus-visible{outline:3px solid #bda5ff;outline-offset:2px}.ft-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:14px;margin:20px 0}.ft-member{border:1px solid #e4dfeb;border-radius:16px;padding:18px;display:grid;gap:10px;align-content:start}.ft-member h3,.ft-member p{margin:0}.ft-member button{justify-self:start}.ft-tag{justify-self:start;background:#eee7ff;color:#5125b5;border-radius:20px;padding:5px 10px;font-size:12px}@media(max-width:600px){.ft-panel{padding:16px}}
</style>
