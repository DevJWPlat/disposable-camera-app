<script setup>
import {computed,ref,watch} from 'vue'
import QRCode from 'qrcode'
import AcListbox from './AcListbox.vue'
import {saveBlob} from '@/composables/api.js'
const props=defineProps({url:{type:String,required:true},title:{type:String,default:''}})
const style=ref('branded'), colour=ref('#171717'), heading=ref('Capture the moment'), logo=ref(true), background=ref('white')
const svg=ref(''),error=ref(''),message=ref('')
const colours=['#171717','#7437ff','#234d38','#66502e','#a42d43','#244c85']
const styles=[{value:'standard',label:'Standard QR code'},{value:'branded',label:'Branded card'}]
const backgrounds=[{value:'white',label:'White'},{value:'transparent',label:'Transparent (use on white only)'}]
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))
const validUrl=computed(()=>{try{const u=new URL(props.url);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.href:''}catch{return ''}})
const image=computed(()=>svg.value?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg.value):'')
function render(){
 error.value='';svg.value=''
 if(!validUrl.value){error.value='No valid guest link is available.';return}
 try{
  const qr=QRCode.create(validUrl.value,{errorCorrectionLevel:'H'})
  const n=qr.modules.size, unit=12, size=(n+8)*unit, branded=style.value==='branded'
  const w=branded?Math.max(680,size+48):size,h=branded?size+190:size
  const x=(w-size)/2,y=branded?100:0
  let path=''
  for(let row=0;row<n;row++)for(let col=0;col<n;col++)if(qr.modules.get(row,col))path+=`M${(col+4)*unit} ${(row+4)*unit}h${unit}v${unit}h-${unit}z`
  const text=(value,yy,font,weight='400')=>`<text x="${w/2}" y="${yy}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${font}" font-weight="${weight}" fill="#171717">${escape(value)}</text>`
  // Brand mark is outside the QR matrix; never cover data or finder patterns.
  const mark=logo.value&&branded?`<g transform="translate(${w/2-12} ${size+122})" fill="${colour.value}"><rect y="4" width="24" height="17" rx="3"/><rect x="7" width="10" height="5" rx="1"/><circle cx="12" cy="12" r="5" fill="white"/></g>`:''
  svg.value=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${branded||background.value==='white'?`<rect width="${w}" height="${h}" fill="white"/>`:''}${branded?text(heading.value.slice(0,36),43,Math.min(30,Math.floor((w-40)/Math.max(1,heading.value.length)*1.65)),'700')+text('Scan to open your camera',75,19):''}<g transform="translate(${x} ${y})"><path d="${path}" fill="${colour.value}" shape-rendering="crispEdges"/></g>${mark}${branded?text('ONLINE DISPOSABLE CAMERA',size+170,17,'700'):''}</svg>`
 }catch(e){error.value='Could not generate QR code: '+e.message}
}
watch([validUrl,style,colour,heading,logo,background],render,{immediate:true})
const filename=()=> (props.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'event')+'-qr'
function downloadSvg(){if(svg.value)saveBlob(new Blob([svg.value],{type:'image/svg+xml'}),filename()+'.svg')}
async function downloadPng(){
 if(!image.value)return
 try{const img=new Image();img.src=image.value;await img.decode();const canvas=document.createElement('canvas');const scale=Math.ceil(1800/Math.max(img.width,img.height));canvas.width=img.width*scale;canvas.height=img.height*scale;const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('PNG conversion failed');saveBlob(blob,filename()+'.png')}catch(e){error.value=e.message}
}
async function copy(){try{await navigator.clipboard.writeText(validUrl.value);message.value='Guest link copied.'}catch{message.value='Copy the guest link shown below.'}}
async function share(){try{await navigator.share({title:props.title||'Event camera',url:validUrl.value})}catch(e){if(e.name!=='AbortError')message.value='Sharing unavailable. Copy the link instead.'}}
const canShare=typeof navigator.share==='function'
</script>
<template>
<section class="ac-card ac-section qr-studio">
 <p class="ac-kicker">QR CODE STUDIO</p><h2 class="ac-h3">Create your QR code</h2><p class="ac-small">Download a print-ready code for your guests. The code uses your permanent guest link, not a preview or admin link.</p>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p>
 <div v-if="validUrl" class="qr-layout">
  <div class="qr-preview"><img v-if="image" :src="image" alt="Scannable QR code for the event guest camera"></div>
  <div class="qr-controls">
   <AcListbox v-model="style" label="Design" :options="styles"/>
   <label class="odc-field"><span class="odc-field__label">QR colour</span><span class="qr-swatches"><button v-for="c in colours" :key="c" type="button" :style="{background:c}" :aria-label="'Colour '+c" :aria-pressed="colour===c" @click="colour=c"/></span></label>
   <template v-if="style==='branded'"><label class="odc-field"><span class="odc-field__label">Heading</span><input v-model="heading" maxlength="36" class="odc-input"/></label><label class="qr-check"><input v-model="logo" type="checkbox"> Include camera mark</label></template>
   <AcListbox v-else v-model="background" label="Background" :options="backgrounds"/>
   <div class="qr-actions"><button type="button" class="ac-btn ac-btn--primary" :disabled="!svg" @click="downloadPng">Download PNG</button><button type="button" class="ac-btn ac-btn--ghost" :disabled="!svg" @click="downloadSvg">Download SVG</button></div>
  </div>
 </div>
 <p v-if="validUrl" class="qr-url"><a :href="validUrl" target="_blank" rel="noopener noreferrer">{{validUrl}}</a></p>
 <div v-if="validUrl" class="qr-actions"><button type="button" class="ac-btn ac-btn--ghost" @click="copy">Copy guest link</button><button v-if="canShare" type="button" class="ac-btn ac-btn--ghost" @click="share">Share</button></div>
 <p v-if="message" role="status">{{message}}</p><p class="ac-small">Use a white background when printing. Test the downloaded code on a phone before distributing it. Draft cameras must be activated before guests can use them.</p>
</section>
</template>
<style scoped>
.qr-studio{display:grid;gap:16px;padding:clamp(16px,3vw,28px);margin:20px 0}.qr-studio p,.qr-studio h2{margin:0}.qr-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start}.qr-preview{background:#fff;border:1px solid #e4dfeb;border-radius:16px;padding:16px;display:grid;place-items:center}.qr-preview img{width:100%;max-width:440px;height:auto}.qr-controls{display:grid;gap:16px;min-width:0}.qr-actions,.qr-swatches{display:flex;flex-wrap:wrap;gap:10px}.qr-swatches button{width:36px;height:36px;border:2px solid white;border-radius:50%;box-shadow:0 0 0 1px #bbb;cursor:pointer}.qr-swatches button[aria-pressed=true]{box-shadow:0 0 0 3px #7437ff}.qr-check{display:flex;gap:8px;align-items:center}.qr-url{overflow-wrap:anywhere}@media(max-width:650px){.qr-layout{grid-template-columns:1fr}}
</style>
