<script setup>
import { computed, ref, watch } from 'vue'
import AcListbox from './AcListbox.vue'
import './founder-fields.css'
const props = defineProps({ modelValue: {type:String, default:''}, label:{type:String, required:true}, disabled:{type:Boolean,default:false} })
const emit = defineEmits(['update:modelValue','validity'])
const day=ref(''), month=ref(''), year=ref('')
const pad=n=>String(n).padStart(2,'0')
const months=['January','February','March','April','May','June','July','August','September','October','November','December']
const monthOptions=months.map((label,i)=>({label,value:pad(i+1)}))
const currentYear=new Date().getUTCFullYear()
const yearOptions=computed(()=>{const min=Math.min(currentYear,Number(year.value)||currentYear);const max=Math.max(currentYear+20,Number(year.value)||currentYear);return Array.from({length:max-min+1},(_,i)=>({value:String(min+i),label:String(min+i)}))})
const maxDay=computed(()=>month.value ? new Date(Date.UTC(Number(year.value)||2000,Number(month.value),0)).getUTCDate() : 31)
const dayOptions=computed(()=>Array.from({length:maxDay.value},(_,i)=>({value:pad(i+1),label:String(i+1)})))
const empty=computed(()=>!day.value&&!month.value&&!year.value)
const complete=computed(()=>!!(day.value&&month.value&&year.value&&Number(day.value)<=maxDay.value))
const valid=computed(()=>empty.value||complete.value)
watch(()=>props.modelValue,value=>{
  const parts=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'')
  year.value=parts?.[1]||''; month.value=parts?.[2]||''; day.value=parts?.[3]||''
  emit('validity',valid.value)
},{immediate:true})
function publish(){
  emit('validity',valid.value)
  if(complete.value) emit('update:modelValue',`${year.value}-${month.value}-${day.value}`)
  else if(empty.value) emit('update:modelValue','')
}
function choose(part,value){
  if(props.disabled)return
  if(part==='day')day.value=value
  if(part==='month')month.value=value
  if(part==='year')year.value=value
  if(Number(day.value)>maxDay.value)day.value=''
  publish()
}
function clear(){if(props.disabled)return;day.value='';month.value='';year.value='';publish()}
</script>
<template>
  <fieldset class="odc-date" :disabled="disabled">
    <legend class="odc-field__label">{{label}}</legend>
    <div class="odc-date__grid">
      <AcListbox label="Day" :model-value="day" :options="dayOptions" :disabled="disabled" @update:model-value="choose('day',$event)" />
      <AcListbox label="Month" :model-value="month" :options="monthOptions" :disabled="disabled" @update:model-value="choose('month',$event)" />
      <AcListbox label="Year" :model-value="year" :options="yearOptions" :disabled="disabled" @update:model-value="choose('year',$event)" />
    </div>
    <p v-if="!valid" class="ac-small" role="status">Choose all three parts of the date.</p>
    <button v-if="!empty" type="button" class="ac-btn ac-btn--ghost ac-btn--small" :disabled="disabled" @click="clear">Clear date</button>
    <p v-else class="ac-small">No expiry date selected.</p>
  </fieldset>
</template>
<style scoped>
.odc-date{border:0;padding:0;margin:0;min-width:0;grid-column:1/-1;display:grid;gap:10px;align-content:start;justify-items:start}.odc-date legend{padding:0;margin-bottom:8px}.odc-date__grid{display:grid;grid-template-columns:minmax(85px,1fr) minmax(145px,1.6fr) minmax(100px,1fr);gap:10px;width:100%;max-width:520px}.odc-date__grid :deep(.odc-listbox__trigger){padding-inline:10px;gap:5px}.odc-date__grid :deep(.odc-listbox__trigger span){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.odc-date__grid :deep(.odc-field:last-child .odc-listbox__menu){left:auto;right:0}.odc-date p{margin:0}@media(max-width:420px){.odc-date__grid{grid-template-columns:1fr;max-width:none}}
</style>
