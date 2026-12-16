<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import QRCode from 'qrcode'
import AcListbox from './AcListbox.vue'
import { saveBlob } from '@/composables/api.js'
import './founder-fields.css'
const props=defineProps({url:{type:String,required:true},title:{type:String,default:''},date:{type:String,default:''},theme:{type:String,default:''},localPreview:{type:Boolean,default:false}})
const palettes={
 'classic-editorial':{label:'Classic Editorial',bg:'#f6f3eb',ink:'#171717',accent:'#81745c',font:'Georgia, serif'},
 'soft-film':{label:'Soft Film',bg:'#f0e6d2',ink:'#392b22',accent:'#a34d30',font:'Georgia, serif'},
 'after-dark':{label:'After Dark',bg:'#16131e',ink:'#f7f4ff',accent:'#c5acf9',font:'Arial, sans-serif'}
}
const chosen=ref('match'), paper=ref('a4'), heading=ref('Capture the moment'), instructions=ref('Scan the QR code, open your camera and capture memories from your favourite people.'), branding=ref(true)
const themes=[{value:'match',label:'Match event theme'},...Object.entries(palettes).map(([value,p])=>({value,label:p.label}))]
const sizes=[{value:'a4',label:'A4 · 210 × 297 mm'},{value:'a5',label:'A5 · 148 × 210 mm'}]
const palette=computed(()=>palettes[chosen.value==='match'?props.theme:chosen.value]||palettes['classic-editorial'])
const canvas=ref(null), error=ref(''), ready=ref(false), busy=ref(false)
const dimensions=computed(()=>paper.value==='a5'?[148,210]:[210,297])
const validUrl=computed(()=>{try{const u=new URL(props.localPreview?'https://example.invalid/':props.url);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.href:''}catch{return ''}})
const dateLabel=computed(()=>{const d=new Date(props.date+'T12:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(props.date)&&Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(d):''})
// Draw from a single layout at 300 pixels per inch. Keep QR modules square and leave a four-module quiet zone.
function wrap(ctx,text,maxWidth,maxLines){
 const words=String(text||'').trim().split(/\s+/), lines=[];let line=''
 for(const word of words){
  if(!word)continue
  const next=line?line+' '+word:word
  if(ctx.measureText(next).width<=maxWidth){line=next;continue}
  if(line){lines.push(line);line=''}
  let chunk=''
  for(const ch of word){if(chunk&&ctx.measureText(chunk+ch).width>maxWidth){lines.push(chunk);chunk=''}chunk+=ch}
  line=chunk
 }
 if(line)lines.push(line)
 if(lines.length>maxLines){lines.length=maxLines;let last=lines[maxLines-1];while(last&&ctx.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);lines[maxLines-1]=last+'…'}
 return lines
}
function draw(){
 ready.value=false;error.value=''
 if(!canvas.value)return
 try{
  if(!validUrl.value)throw new Error('No valid permanent guest URL available.')
  const c=canvas.value,[mmW,mmH]=dimensions.value,p=palette.value
  c.width=Math.round(mmW/25.4*300);c.height=Math.round(mmH/25.4*300)
  const ctx=c.getContext('2d');if(!ctx)throw new Error('Canvas is unavailable.')
  const W=c.width,H=c.height
  ctx.fillStyle=p.bg;ctx.fillRect(0,0,W,H)
  ctx.strokeStyle=p.accent;ctx.lineWidth=W*.003;ctx.strokeRect(W*.055,H*.04,W*.89,H*.92)
  ctx.textAlign='center';ctx.textBaseline='middle'
  function text(value,y,size,colour,font,weight='normal',limit=1){
   ctx.font=`${weight} ${Math.round(W*size)}px ${font}`;ctx.fillStyle=colour
   const lines=wrap(ctx,value,W*.76,limit)
   lines.forEach((line,i)=>ctx.fillText(line,W/2,H*y+(i-(lines.length-1)/2)*W*size*1.18))
  }
  text(dateLabel.value,.095,.035,p.accent,'Arial, sans-serif','bold')
  text(props.title.slice(0,100)||'Your event',.19,.075,p.ink,p.font,'normal',2)
  text(heading.value,.31,.052,p.ink,p.font,'bold',2)
  const qr=QRCode.create(validUrl.value,{errorCorrectionLevel:'H'}),n=qr.modules.size
  const module=Math.floor(W*.53/(n+8)),side=module*(n+8),x=Math.floor((W-side)/2),y=Math.floor(H*.405)
  ctx.fillStyle='#ffffff';ctx.fillRect(x,y,side,side);ctx.fillStyle='#111111'
  for(let row=0;row<n;row++)for(let col=0;col<n;col++)if(qr.modules.get(row,col))ctx.fillRect(x+(col+4)*module,y+(row+4)*module,module,module)
  text('SCAN TO OPEN YOUR CAMERA',.81,.03,p.accent,'Arial, sans-serif','bold')
  text(instructions.value,.865,.031,p.ink,'Arial, sans-serif','normal',3)
  if(branding.value)text('ONLINE DISPOSABLE CAMERA',.94,.023,p.ink,'Arial, sans-serif','bold')
  if(props.localPreview)text('LOCAL TEST PREVIEW · NOT FOR GUESTS',.975,.019,p.accent,'Arial, sans-serif','bold')
  ready.value=true
 }catch(e){error.value=e.message}
}
onMounted(draw)
watch([paper,palette,heading,instructions,branding,validUrl,()=>props.title,dateLabel,()=>props.localPreview],draw,{flush:'post'})
const filename=()=>((props.title||'event').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'event')+'-'+paper.value+(props.localPreview?'-test-preview':'')+'-poster'
const encode=s=>new TextEncoder().encode(s)
// Single-page PDF with an embedded 300ppi JPEG, exact physical page dimensions and no external service.
async function pdfBlob(c,mmW,mmH){
 const jpeg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.97))
 if(!jpeg)throw new Error('Could not create poster image.')
 const bytes=new Uint8Array(await jpeg.arrayBuffer()), w=(mmW*72/25.4).toFixed(5),h=(mmH*72/25.4).toFixed(5)
 const content=`q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`
 const parts=[];let length=0;const offsets=[0]
 function append(v){const b=typeof v==='string'?encode(v):v;parts.push(b);length+=b.length}
 function obj(n,body){offsets[n]=length;append(`${n} 0 obj\n${body}\nendobj\n`)}
 append('%PDF-1.4\n');append(new Uint8Array([37,226,227,207,211,10]))
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
 obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
 offsets[4]=length;append(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);append(bytes);append('\nendstream\nendobj\n')
 obj(5,`<< /Length ${encode(content).length} >>\nstream\n${content}endstream`)
 const xref=length;append('xref\n0 6\n0000000000 65535 f \n')
 for(let i=1;i<=5;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
 append(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
 return new Blob(parts,{type:'application/pdf'})
}
async function download(format){
 if(!ready.value||busy.value)return
 busy.value=true;error.value=''
 try{
  // Snapshot to avoid mismatched dimensions if settings change during export.
  const c=document.createElement('canvas');c.width=canvas.value.width;c.height=canvas.value.height;c.getContext('2d').drawImage(canvas.value,0,0)
  const name=filename(),[w,h]=dimensions.value
  const blob=format==='pdf'?await pdfBlob(c,w,h):await new Promise(resolve=>c.toBlob(resolve,'image/png'))
  if(!blob)throw new Error('Download generation failed.')
  saveBlob(blob,name+'.'+format)
 }catch(e){error.value=e.message}finally{busy.value=false}
}
</script>
<template>
<section class="ac-card ac-section poster-studio">
 <p class="ac-kicker">PRINTABLE POSTER STUDIO</p>
 <h2 class="ac-h3">Create your event poster</h2>
 <p class="ac-small">Personalise a poster for your tables, welcome area or venue. Download and print as many copies as you need.</p>
 <p v-if="localPreview" class="ac-note">Local test preview only. Downloads contain a sample QR code and are marked as not for guests.</p>
 <p v-if="error" class="ac-error" role="alert">{{error}}</p>
 <div class="ps-layout">
  <div class="ps-preview"><canvas ref="canvas" aria-label="Preview of your event poster" /></div>
  <div class="ps-controls">
   <AcListbox v-model="chosen" label="Poster design" :options="themes" :disabled="busy" />
   <AcListbox v-model="paper" label="Print size" :options="sizes" :disabled="busy" />
   <label class="odc-field"><span class="odc-field__label">Heading</span><input v-model="heading" class="odc-input" maxlength="60" :disabled="busy" /></label>
   <label class="odc-field"><span class="odc-field__label">Guest instructions</span><textarea v-model="instructions" class="odc-input" rows="4" maxlength="150" :disabled="busy" /></label>
   <label class="ps-check"><input v-model="branding" type="checkbox" :disabled="busy" /> Include Online Disposable Camera branding</label>
   <div class="ps-actions"><button type="button" class="ac-btn ac-btn--primary" :disabled="!ready||busy" @click="download('pdf')">Download PDF</button><button type="button" class="ac-btn ac-btn--ghost" :disabled="!ready||busy" @click="download('png')">Download PNG</button></div>
   <p class="ac-small">PDF uses exact paper dimensions. Print at actual size (100%). Test the QR code before distributing. No bleed; suitable for ordinary home or office printing.</p>
  </div>
 </div>
</section>
</template>
<style scoped>
.poster-studio{display:grid;gap:18px;padding:clamp(16px,3vw,28px);margin:20px 0}.poster-studio p,.poster-studio h2{margin:0}.ps-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start}.ps-preview{padding:14px;background:#fff;border:1px solid #e4dfeb;border-radius:16px;display:grid;place-items:center}.ps-preview canvas{width:100%;height:auto;max-width:420px;box-shadow:0 2px 12px #0002}.ps-controls{display:grid;gap:16px;min-width:0}.ps-controls textarea{width:100%;resize:vertical;min-height:100px}.ps-actions{display:flex;flex-wrap:wrap;gap:10px}.ps-check{display:flex;align-items:center;gap:10px}.ps-check input{accent-color:#7437ff}@media(max-width:650px){.ps-layout{grid-template-columns:1fr}}
</style>
