<script setup>
import PosterStudio from "./PosterStudio.vue"
import QrStudio from "./QrStudio.vue"
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '@/composables/api.js'
import { longDate, longDateTime } from '@/composables/eventFormat.js'
import { THEME_CHOICES, THEME_FIELDS, getPath, setPath, placeholderFor, themeLabel } from '@/builder/themeFields.js'
import BdDateField from '@/builder/BdDateField.vue'
import AccountHeader from './AccountHeader.vue'
import GuestPicker from './GuestPicker.vue'
import PassCard from './PassCard.vue'
import { loadPricing, money, quoteFor, waitUntil, clearQuery } from './useAccount.js'
import { resizeImage, isoToLocalInput, localInputToIso } from './photos.js'
import '@/builder/builder.css'
import './account.css'
import './founder-fields.css'

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const event = ref(null)
const previewKey = ref(0)
const previewDialog = ref(null)
const previewOpen = ref(false)
const localEditor = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
const localPreviewPath = computed(() => event.value ? `/__dev/account-preview/${encodeURIComponent(event.value.slug)}` : '')
function openPreview() { previewOpen.value = true; previewDialog.value?.showModal() }
function closePreview() { previewDialog.value?.close() }
const uploads = reactive({})
function eventMinimumDate() {
  const now = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const form = reactive({ theme: '', title: '', eventDate: '', galleryUnlockLocal: '', tierGuests: 50, settings: {} })

const themeName = () => (event.value?.bespoke ? 'Custom design' : themeLabel(form.theme))
const isDraft = computed(() => event.value?.status === 'draft')
const isOwner = computed(() => event.value?.role === 'owner')
const activeTab = ref('design')
const editorTabs = computed(() => [
  { key: 'design', label: 'Design' },
  { key: 'details', label: 'Event details' },
  { key: 'gallery', label: 'Gallery' },
  { key: 'share', label: 'Share & test' },
  ...(isDraft.value ? [{ key: 'purchase', label: 'Go live' }] : []),
])
const activeTabIndex = computed(() =>
  editorTabs.value.findIndex(tab => tab.key === activeTab.value)
)
const previousTab = computed(() =>
  editorTabs.value[activeTabIndex.value - 1] || null
)
const nextTab = computed(() =>
  editorTabs.value[activeTabIndex.value + 1] || null
)

function navigateTab(key) {
  activeTab.value = key
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

watch(isDraft, (draft) => {
  if (!draft && activeTab.value === 'purchase') activeTab.value = 'share'
})
const fields = computed(() => (event.value?.bespoke ? [] : THEME_FIELDS[form.theme] || []))
const cameraUrl = computed(() => (event.value ? `https://${event.value.host}/` : ''))
const previewUrl = computed(() => localEditor
  ? `/?odcLocalPreview=${encodeURIComponent(event.value?.slug || '')}&preview=${previewKey.value}`
  : `${cameraUrl.value}?preview=${previewKey.value}`)
const quote = computed(() => (isDraft.value ? quoteFor(form.tierGuests) : null))
const overBooked = computed(() => event.value && !isDraft.value && event.value.tierGuests && event.value.guests > event.value.tierGuests)

const unlockWarning = computed(() => {
  if (!form.eventDate || !form.galleryUnlockLocal) return ''
  return form.galleryUnlockLocal.slice(0, 10) < form.eventDate ? 'This is before your event, so you’d see photos as they’re taken.' : ''
})

function loadEvent(e) {
  event.value = e
  form.theme = e.theme
  form.title = e.title
  form.eventDate = e.eventDate
  form.galleryUnlockLocal = isoToLocalInput(e.galleryUnlockAt)
  form.tierGuests = e.tierGuests || 50
  form.settings = JSON.parse(JSON.stringify(e.settings || {}))
}

function payload() {
  return {
    ...(event.value?.bespoke ? {} : { theme: form.theme }),
    title: form.title.trim(),
    eventDate: form.eventDate,
    galleryUnlockAt: localInputToIso(form.galleryUnlockLocal),
    ...(isDraft.value ? { tierGuests: form.tierGuests } : {}),
    settings: form.settings,
  }
}

// ---------- autosave: about a second after the last change ----------
const saveState = ref('idle')
const saveError = ref('')
let lastSaved = ''
let timer = null
let inFlight = null

async function saveNow() {
  if (!event.value) return
  clearTimeout(timer)
  if (inFlight) await inFlight
  const body = JSON.stringify(payload())
  if (body === lastSaved) {
    if (saveState.value === 'pending') saveState.value = 'saved'
    return
  }
  if (!form.title.trim()) {
    saveState.value = 'error'
    saveError.value = 'Your event needs a name.'
    return
  }
  saveState.value = 'saving'
  saveError.value = ''
  inFlight = apiRequest(`/api/account/events/${event.value.slug}`, { method: 'PUT', body })
    .then((data) => {
      event.value = data.event
      lastSaved = body
      saveState.value = 'saved'
      previewKey.value++
    })
    .catch((err) => {
      saveState.value = 'error'
      saveError.value = err.message
    })
    .finally(() => {
      inFlight = null
    })
  await inFlight
}

watch(
  () => JSON.stringify(payload()),
  (body) => {
    if (!event.value || body === lastSaved) return
    saveState.value = 'pending'
    clearTimeout(timer)
    timer = setTimeout(saveNow, 900)
  },
)

const statusText = computed(() => ({
  pending: 'Saving soon…',
  saving: 'Saving…',
  saved: 'All changes saved',
  error: saveError.value || 'Couldn’t save',
}[saveState.value] || ''))

// ---------- design ----------
function friendlyLabel(label) {
  return ({
    'square photo under the names': 'Welcome photo',
    'big welcome word': 'Welcome heading',
    'line under the welcome': 'Welcome message',
    'big line near the button': 'Main message',
    'small line under it': 'Supporting message',
  })[String(label).toLowerCase()] || label
}
const fieldValue = (path) => getPath(form.settings, path) ?? ''
const setField = (path, value) => setPath(form.settings, path, value)
function photoUrl(path) {
  const name = getPath(form.settings, path)
  return name && event.value ? (localEditor
    ? `${localPreviewPath.value}/image/${encodeURIComponent(name)}`
    : `https://${event.value.host}/api/event/image/${encodeURIComponent(name)}`) : ''
}

async function uploadPhoto(path, fileEvent) {
  const file = fileEvent.target.files?.[0]
  if (!file || !event.value) return
  uploads[path] = 'Uploading…'
  try {
    const blob = await resizeImage(file)
    const name = `${path.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${Date.now().toString(36)}.jpg`
    const response = await fetch(`/api/account/events/${event.value.slug}/photo?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.ok) throw new Error(data?.error || 'Upload failed.')
    setField(path, data.name)
    uploads[path] = ''
    await saveNow()
  } catch (err) {
    uploads[path] = err.message
  } finally {
    fileEvent.target.value = ''
  }
}

// ---------- test camera ----------
const copied = ref(false)
const resetState = ref('')
async function copyLink() {
  try {
    await navigator.clipboard.writeText(cameraUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    copied.value = false
  }
}
async function resetPreview() {
  resetState.value = 'busy'
  try {
    await apiRequest(`/api/account/events/${event.value.slug}/reset-preview`, { method: 'POST', body: '{}' })
    resetState.value = 'done'
    previewKey.value++
  } catch (err) {
    resetState.value = err.message
  }
}

// ---------- go live ----------
const cancelBusy = ref(false)

async function cancelCheckout() {
  if (cancelBusy.value || payBusy.value) return
  cancelBusy.value = true
  payMessage.value = ''

  try {
    await saveNow()
    if (saveState.value === 'error') {
      payMessage.value = 'Please save your changes before cancelling checkout.'
      return
    }

    const data = await apiRequest(
      `/api/account/events/${event.value.slug}/cancel-checkout`,
      { method: 'POST', body: '{}' }
    )

    event.value = data.event
    confirmDelete.value = false
    deleteError.value = ''
    payMessage.value = 'Checkout cancelled. No payment has been taken.'
  } catch (err) {
    payMessage.value = err.message
  } finally {
    cancelBusy.value = false
  }
}

const payBusy = ref(false)
const payMessage = ref('')
const staffBenefit = ref(null)
const staffBusy = ref(false)
const staffError = ref('')
async function refreshStaff(){try{staffBenefit.value=(await apiRequest('/api/account/staff-benefits')).staff}catch{staffBenefit.value=null}}
onMounted(refreshStaff)
const staffEligible=computed(()=>!!staffBenefit.value && (staffBenefit.value.unlimited || staffBenefit.value.remaining>0) && Number(form.tierGuests)<=staffBenefit.value.maxGuests && [25,50,100,175,250].includes(Number(form.tierGuests)))
async function activateStaff(){
 if(staffBusy.value||payBusy.value||cancelBusy.value||promoBusy.value||promoApplied.value||!isOwner.value||!isDraft.value||!staffEligible.value||event.value.checkoutPending)return
 staffBusy.value=true;staffError.value=''
 const slug=event.value.slug, guests=Number(form.tierGuests)
 try{
  await saveNow()
  if(saveState.value!=='saved'||lastSaved!==JSON.stringify(payload())||!isDraft.value||event.value.slug!==slug||Number(form.tierGuests)!==guests)throw new Error('Save current event details first.')
  const data=await apiRequest(`/api/account/events/${slug}/staff-redeem`,{method:'POST',body:JSON.stringify({guests})})
  loadEvent(data.event);lastSaved=JSON.stringify(payload());previewKey.value++;justWentLive.value=true
  await refreshStaff();await loadPricing({force:true}).catch(()=>{})
 }catch(e){staffError.value=e.message;await refreshStaff()}finally{staffBusy.value=false}
}
const promoCode = ref('')
const promoBusy = ref(false)
const promoMessage = ref('')
const promoResult = ref(null)
const promoApplied = computed(() => Boolean(promoResult.value &&
  promoResult.value.code === promoCode.value.trim().toUpperCase() &&
  promoResult.value.guests === Number(form.tierGuests) && promoResult.value.slug === event.value?.slug))
watch(() => [promoCode.value, form.tierGuests, event.value?.slug], () => {
  promoResult.value = null
  promoMessage.value = ''
})
async function promoAction(redeem = false) {
  if (staffBusy.value || payBusy.value || cancelBusy.value || promoBusy.value || !isDraft.value || !isOwner.value) return
  if (redeem && !promoApplied.value) return
  promoBusy.value = true
  promoMessage.value = ''
  const code = promoCode.value.trim().toUpperCase()
  const guests = Number(form.tierGuests)
  const slug = event.value.slug
  try {
    await saveNow()
    if (saveState.value !== 'saved' || lastSaved !== JSON.stringify(payload()) || !isDraft.value ||
        event.value.slug !== slug || Number(form.tierGuests) !== guests || promoCode.value.trim().toUpperCase() !== code)
      throw new Error('Save your current event details before using a code.')
    const data = await apiRequest(`/api/account/events/${slug}/${redeem ? 'promo-redeem' : 'promo-check'}`, {
      method: 'POST', body: JSON.stringify({code,guests})
    })
    if (redeem) {
      loadEvent(data.event)
      lastSaved = JSON.stringify(payload())
      previewKey.value++
      await loadPricing({force:true}).catch(() => {})
      justWentLive.value = true
    } else if (promoCode.value.trim().toUpperCase() === code && Number(form.tierGuests) === guests && event.value?.slug === slug) {
      promoResult.value = {...data.promotion,slug}
    }
  } catch (err) {
    promoResult.value = null
    promoMessage.value = err.message
  } finally { promoBusy.value = false }
}
function removePromo() { promoCode.value = ''; promoResult.value = null; promoMessage.value = '' }
async function goLive() {
  if (staffBusy.value || promoBusy.value || promoApplied.value || payBusy.value || cancelBusy.value) return
  if (payBusy.value || cancelBusy.value) return
  payBusy.value = true
  payMessage.value = ''
  try {
    await saveNow()
    if (saveState.value === 'error') return
    if (quote.value?.includedInPass) {
      const data = await apiRequest(`/api/account/events/${event.value.slug}/go-live`, { method: 'POST', body: '{}' })
      loadEvent(data.event)
      lastSaved = JSON.stringify(payload())
      previewKey.value++
      await loadPricing({ force: true }).catch(() => {})
    } else {
      const data = await apiRequest(`/api/account/events/${event.value.slug}/checkout`, { method: 'POST', body: '{}' })
      // Off to Stripe's payment page; they come back to ?paid=1.
      window.location.href = data.url
      return
    }
  } catch (err) {
    payMessage.value = err.message
  } finally {
    payBusy.value = false
  }
}

// ---------- back from Stripe ----------
const returning = ref('') // '' | 'paid' | 'pass' | 'slow'
async function afterPayment() {
  const fetchEvent = async () => (await apiRequest(`/api/account/events/${route.params.slug}`)).event
  if (route.query.paid) {
    returning.value = 'paid'
    clearQuery()
    const live = await waitUntil(fetchEvent, (e) => e.status !== 'draft')
    if (live) {
      loadEvent(live)
      lastSaved = JSON.stringify(payload())
      previewKey.value++
      returning.value = ''
      justWentLive.value = true
    } else {
      returning.value = 'slow'
    }
  } else if (route.query.pass) {
    returning.value = 'pass'
    clearQuery()
    await waitUntil(() => loadPricing({ force: true }), (p) => p.pass.active)
    returning.value = ''
  }
}
const justWentLive = ref(false)

const confirmDelete = ref(false)
const deleteError = ref('')
async function deleteDraft() {
  deleteError.value = ''
  try {
    await apiRequest(`/api/account/events/${event.value.slug}`, { method: 'DELETE' })
    router.replace('/')
  } catch (err) {
    deleteError.value = err.message
  }
}

onMounted(async () => {
  try {
    const [data] = await Promise.all([apiRequest(`/api/account/events/${route.params.slug}`), loadPricing({ force: true })])
    loadEvent(data.event)
    lastSaved = JSON.stringify(payload())
    saveState.value = 'saved'
  } catch (err) {
    loadError.value = err.message
  } finally {
    loading.value = false
  }
  if (event.value) afterPayment()
})
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-page ac-editor">
      <RouterLink class="ac-back" to="/"><span aria-hidden="true">←</span> Your events</RouterLink>

      <p v-if="loading" class="ac-lead">Loading…</p>
      <p v-else-if="loadError" class="ac-error" role="alert">{{ loadError }}</p>

      <template v-else-if="event">
        <div class="ac-page__head ac-page__head--event">
          <div>
            <p class="ac-kicker">{{ isDraft ? 'DRAFT · NOT LIVE YET' : 'LIVE' }}</p>
            <h1 class="ac-h1">{{ form.title || event.title }}</h1>
            <p class="ac-event__host">{{ event.host }}</p>
          </div>
          <p class="ac-save" :class="`ac-save--${saveState}`" role="status">{{ statusText }}</p>
        </div>

        <p v-if="returning === 'paid'" class="ac-banner" role="status">Checking your payment and preparing your camera…</p>
        <p v-else-if="returning === 'pass'" class="ac-banner" role="status">Checking your yearly pass payment…</p>
        <p v-else-if="returning === 'slow'" class="ac-banner ac-banner--warn" role="status">We’re still waiting for payment confirmation. Please don’t pay again. Refresh this page in a moment to check your event, or contact us if you need help.</p>
        <section v-else-if="justWentLive" class="ac-card ac-activation" role="status">
          <div class="ac-activation__icon" aria-hidden="true">✓</div>
          <h2 class="ac-h2">Your camera is live!</h2>
          <p class="ac-lead">
            You're ready to capture memories with your guests.
          </p>
          <div v-if="!localEditor" class="ac-linkbox">
            <span>{{ event.host }}</span>
            <button class="ac-btn ac-btn--ghost ac-btn--small"
              type="button" @click="copyLink">
              {{ copied ? 'Copied' : 'Copy link' }}
            </button>
          </div>
          <div class="ac-actions">
            <button class="ac-btn ac-btn--primary"
              type="button"
              @click="navigateTab('share'); justWentLive = false">
              Share your camera
            </button>
            <button class="ac-btn ac-btn--ghost"
              type="button"
              @click="navigateTab('design'); justWentLive = false">
              Continue editing
            </button>
          </div>
          <p v-if="localEditor" class="ac-small">
            Public camera links are unavailable in local design mode.
          </p>
        </section>

        <nav class="ac-editor-tabs" aria-label="Event settings">
          <button
            v-for="tab in editorTabs"
            :key="tab.key"
            type="button"
            :class="{ 'is-active': activeTab === tab.key }"
            :aria-pressed="activeTab === tab.key"
            @click="navigateTab(tab.key)"
          >{{ tab.label }}</button>
        </nav>

        <div class="ac-setup">
          <div class="ac-setup__main">
            <!-- Live: the essentials first -->
            <section v-if="!isDraft" v-show="activeTab === 'share'" class="ac-card ac-section">
              <h2 class="ac-h3">Your camera is live</h2>
              <p class="ac-small ac-small--tight">Guests scan your QR code or open {{ event.host }}.<template v-if="event.galleryUnlockAt"> Your gallery opens on {{ longDateTime(event.galleryUnlockAt) }}.</template></p>
              <dl class="ac-event__stats">
                <div><dt>Guests</dt><dd>{{ event.guests }}<small v-if="event.tierGuests"> of {{ event.tierGuests }}</small></dd></div>
                <div><dt>Photos</dt><dd>{{ event.photos }}</dd></div>
              </dl>
              <p v-if="overBooked" class="ac-note">More guests have joined than you booked for. Nobody is turned away, but get in touch and I’ll upgrade you to the right&nbsp;size.</p>
              <p v-if="localEditor" class="ac-note">Public camera and organiser links are unavailable in local design mode.</p>
              <div v-else class="ac-actions">
                <a class="ac-btn ac-btn--primary" :href="`${cameraUrl}admin`">Open dashboard</a>
                <a class="ac-link" :href="cameraUrl" target="_blank" rel="noopener">View camera <span aria-hidden="true">↗</span></a>
              </div>
            </section>

            <!-- Draft: try it -->
            <section v-if="isDraft" v-show="activeTab === 'share'" class="ac-card ac-section">
              <h2 class="ac-h3">Try it on your phone</h2>
              <p class="ac-small ac-small--tight">Open your camera and take up to {{ event.previewShots }} test photos, just like a guest would. Test photos are never saved and don’t count as&nbsp;guests.</p>
              <p v-if="localEditor" class="ac-note">Local design preview only. The public camera link is not connected to this local event.</p>
              <div v-else class="ac-linkbox">
                <span>{{ event.host }}</span>
                <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
                <a class="ac-btn ac-btn--primary ac-btn--small" :href="cameraUrl" target="_blank" rel="noopener">Open</a>
              </div>
              <p v-if="!localEditor" class="ac-small">
                Used all your test shots?
                <button class="ac-textbtn" type="button" :disabled="resetState === 'busy'" @click="resetPreview">Start the test again</button>
                <span v-if="resetState === 'done'" class="ac-ok"> Done. Reload the camera for a fresh&nbsp;roll.</span>
                <span v-else-if="resetState && resetState !== 'busy'" class="ac-error"> {{ resetState }}</span>
              </p>
            </section>

            <div v-if="activeTab === 'share'">
              <p v-if="localEditor" class="ac-note">
                Local QR preview only. This sample code does not open a real event.
              </p>
              <QrStudio
                :url="localEditor ? 'https://example.invalid/' : cameraUrl"
                :title="event.title"
              />
              <PosterStudio
                :url="cameraUrl"
                :title="event.title"
                :date="event.eventDate"
                :theme="event.theme"
                :local-preview="localEditor"
              />

            </div>

            <section v-show="activeTab === 'design'" class="ac-card ac-section">
              <h2 class="ac-h3">Personalise your design</h2>
              <p class="ac-small ac-small--tight">Choose a theme and make it your own. The preview updates after saving.</p>
              <template v-if="event.bespoke">
                <p class="ac-small ac-small--tight">Your event has a design made just for it, so there’s nothing to change here.</p>
              </template>
              <template v-else>
                <div class="ac-themes ac-themes--small">
                  <button
                    v-for="t in THEME_CHOICES"
                    :key="t.key"
                    type="button"
                    class="ac-theme"
                    :class="{ 'ac-theme--on': form.theme === t.key }"
                    :aria-pressed="form.theme === t.key"
                    @click="form.theme = t.key"
                  >
                    <span class="ac-theme__swatch" :style="{ background: t.swatch[0] }"><i :style="{ background: t.swatch[1] }"></i></span>
                    <strong>{{ t.label }}</strong>
                    <small>{{ t.bestFor }}</small>
                  </button>
                </div>
                <div class="ac-fields">
                  <template v-for="field in fields" :key="`${form.theme}-${field.path}`">
                    <div v-if="field.type === 'photo'" class="ac-field">
                      <span>{{ friendlyLabel(field.label).toUpperCase() }}</span>
                      <div class="ac-photo">
                        <div class="ac-photo__thumb" :style="photoUrl(field.path) ? { backgroundImage: `url(${photoUrl(field.path)})` } : {}">
                          <span v-if="!photoUrl(field.path)">Sample photo</span>
                        </div>
                        <div class="ac-photo__side">
                          <label class="ac-btn ac-btn--ghost ac-btn--small ac-upload">
                            {{ photoUrl(field.path) ? 'Change photo' : 'Add your photo' }}
                            <input type="file" accept="image/*" @change="uploadPhoto(field.path, $event)" />
                          </label>
                          <small v-if="uploads[field.path]">{{ uploads[field.path] }}</small>
                          <small v-else-if="field.hint">{{ field.hint }}</small>
                        </div>
                      </div>
                    </div>
                    <label v-else class="ac-field">
                      <span>{{ friendlyLabel(field.label).toUpperCase() }}</span>
                      <textarea
                        v-if="field.type === 'textarea'"
                        rows="3"
                        :value="fieldValue(field.path)"
                        :placeholder="placeholderFor(form.theme, field.path)"
                        @input="setField(field.path, $event.target.value)"
                      ></textarea>
                      <input
                        v-else
                        :value="fieldValue(field.path)"
                        :placeholder="placeholderFor(form.theme, field.path)"
                        @input="setField(field.path, $event.target.value)"
                      />
                    </label>
                  </template>
                  <small class="ac-small ac-small--tight">Leave a box empty to keep the wording shown in&nbsp;grey.</small>
                </div>
              </template>
            </section>

            <section v-show="activeTab === 'details'" class="ac-card ac-section">
              <h2 class="ac-h3">Event details</h2>
              <p class="ac-small ac-small--tight">Manage your event name, date and guest package.</p>
              <div class="ac-fields">
                <label class="ac-field">
                  <span>EVENT NAME</span>
                  <input v-model="form.title" maxlength="80" />
                </label>
                <div class="ac-fields ac-fields--2">
                  <div class="ac-field">
                    <span>DATE</span>
                    <BdDateField v-model="form.eventDate" :min-date="eventMinimumDate()" />
                  </div>

                </div>
                <div class="ac-field">
                  <span>GUESTS</span>
                  <template v-if="isDraft">
                    <GuestPicker v-model="form.tierGuests" />
                    <small>A rough guess is fine. Nobody is turned away if more&nbsp;join.</small>
                  </template>
                  <p v-else class="ac-small ac-small--tight">Up to {{ event.tierGuests || 'your agreed number of' }} guests. Need more? Get in touch and I’ll upgrade&nbsp;you.</p>
                </div>
                <p v-if="event.storageUntil" class="ac-small ac-small--tight">Your photos are kept until {{ longDate(event.storageUntil) }}, three months after your event. Download them any time before&nbsp;then.</p>
              </div>
            </section>

            <section v-show="activeTab === 'gallery'" class="ac-card ac-section">
              <h2 class="ac-h3">Gallery settings</h2>
              <p class="ac-small ac-small--tight">Choose when everyone can relive the memories.</p>
              <div class="ac-fields">
                  <div class="ac-field">
                    <span>GALLERY OPENS</span>
                    <BdDateField v-model="form.galleryUnlockLocal" with-time placeholder="Choose a date and time" />
                    <small>Photos stay a surprise until then, even for&nbsp;you.</small>
                    <p v-if="unlockWarning" class="ac-error">{{ unlockWarning }}</p>
                  </div>
              </div>
            </section>

            <!-- Draft: go live -->
            <section v-if="isDraft" v-show="activeTab === 'purchase'" class="ac-card ac-section ac-golive">
              <h2 class="ac-h2">Ready to go live?</h2>
              <p class="ac-small ac-small--tight">
                Activate your personalised camera and start
                capturing memories with your guests.
              </p>
              <template v-if="!isOwner">
                <p class="ac-small ac-small--tight">The person who created this event puts it live when they’re&nbsp;ready.</p>
              </template>
              <template v-else-if="quote">
                <div class="ac-purchase-summary">
                <p class="ac-purchase-summary__label">YOUR EVENT PACKAGE</p>
                <div class="ac-golive__row">
                  <div>
                    <p class="ac-golive__what">Up to {{ quote.guests }} guests · {{ themeName() }}</p>
                    <p class="ac-small ac-small--tight">{{ form.title }}</p>
                  </div>
                  <p v-if="!promoApplied" class="ac-golive__price">
                    <template v-if="quote.includedInPass"><strong>£0</strong><span>with your pass</span></template>
                    <template v-else><strong>{{ money(quote.payPence) }}</strong><span>{{ quote.staffDiscountPercent ? `${quote.staffDiscountPercent}% staff discount` : quote.payPence < quote.fullPence ? 'with your pass' : 'one-off' }}</span></template>
                  </p>
                </div>
                <ul class="ac-purchase-features">
                  <li>25 photographs per guest</li>
                  <li>Your personalised camera design</li>
                  <li>No app download for guests</li>
                  <li>Private event gallery</li>
                  <li>Three months of photo storage</li>
                </ul>
                </div>
                <div v-if="staffEligible && !promoApplied && !quote.includedInPass" class="odc-promo-entry">
                  <strong>Covered by your Staff Pass · £0.00</strong>
                  <p class="ac-small">{{staffBenefit.unlimited?'Unlimited complimentary events':staffBenefit.remaining+' complimentary events remaining'}}. No payment details required.</p>
                  <button type="button" class="ac-btn ac-btn--primary ac-btn--block" :disabled="staffBusy || payBusy || cancelBusy || promoBusy || event.checkoutPending" @click="activateStaff">{{staffBusy?'Activating…':'Activate using Staff Pass'}}</button>
                  <p v-if="event.checkoutPending" class="ac-small">Cancel your outstanding checkout first.</p>
                </div>
                <div v-if="staffBenefit && !staffEligible && !promoApplied && !quote.includedInPass" class="odc-promo-entry">
                  <strong>Your Staff Pass</strong>
                  <p class="ac-small" v-if="!staffBenefit.unlimited && staffBenefit.remaining===0">You have used all your complimentary events for this allowance year.</p>
                  <p class="ac-small" v-else>Your complimentary allowance covers up to {{staffBenefit.maxGuests}} guests. This package is for {{quote.guests}} guests.</p>
                  <p v-if="quote.staffDiscountPercent" class="ac-small">{{quote.staffDiscountPercent}}% staff discount applied. You save {{money(quote.fullPence-quote.payPence)}}.</p>
                  <p v-else-if="staffBenefit.discountPercent && quote.payPence < quote.fullPence" class="ac-small">Your yearly pass price applies instead of a staff discount.</p>
                </div>
                <p v-if="staffError" class="ac-error" role="alert">{{staffError}}</p>
                <div class="odc-promo-entry">
                  <label class="odc-field"><span class="odc-field__label">Have a promotional code?</span>
                    <input class="odc-input" v-model.trim="promoCode" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Enter your code" :disabled="staffBusy || promoBusy || payBusy || cancelBusy" />
                  </label>
                  <div class="odc-promo-actions">
                    <button v-if="!promoApplied" type="button" class="ac-btn ac-btn--ghost" :disabled="staffBusy || promoBusy || payBusy || cancelBusy || !promoCode" @click="promoAction(false)">{{ promoBusy ? 'Checking…' : 'Apply code' }}</button>
                    <button v-else type="button" class="ac-btn ac-btn--ghost" :disabled="staffBusy || promoBusy || payBusy || cancelBusy" @click="removePromo">Remove code</button>
                  </div>
                  <p v-if="promoMessage" class="ac-error" role="alert">{{ promoMessage }}</p>
                  <div v-if="promoApplied" class="odc-promo-success" role="status"><strong>Code applied · £0.00</strong><p>Your selected package is covered. No card or annual pass credit needed.</p></div>
                  <button v-if="promoApplied" class="ac-btn ac-btn--primary ac-btn--block" type="button" :disabled="staffBusy || promoBusy || payBusy || cancelBusy" @click="promoAction(true)">{{ promoBusy ? 'Activating…' : 'Activate free event' }}</button>
                </div>
                <button v-if="!promoApplied" class="ac-btn ac-btn--primary ac-btn--block" type="button" :disabled="staffBusy || payBusy || cancelBusy || promoBusy" @click="goLive">
                  {{ payBusy ? 'One moment…' : quote.includedInPass ? 'Go live' : `Continue to checkout · ${money(quote.payPence)}` }}
                </button>
                <div v-if="event.checkoutPending" class="ac-checkout-pending">
                  <strong>You have an outstanding checkout.</strong>
                  <p class="ac-small">
                    Continue with your payment, or cancel the checkout
                    if you've changed your mind.
                  </p>
                  <button
                    type="button"
                    class="ac-btn ac-btn--ghost ac-btn--small"
                    :disabled="cancelBusy || payBusy"
                    @click="cancelCheckout"
                  >
                    {{ cancelBusy ? 'Cancelling…' : 'Cancel checkout' }}
                  </button>
                </div>
                <p v-if="payMessage" class="ac-note" role="status">{{ payMessage }}</p>
                <p v-if="!quote.includedInPass" class="ac-purchase-secure">
                  Secure payment powered by Stripe
                </p>
                <details v-if="!quote.includedInPass" class="ac-purchase-pass">
                  <summary>Planning multiple events? Explore the yearly pass.</summary>
                  <PassCard :quote="quote" compact />
                </details>
              </template>
              <p class="ac-delete">
                <button v-if="!confirmDelete" class="ac-textbtn ac-textbtn--muted" type="button" @click="confirmDelete = true">Delete this draft</button>
                <template v-else>
                  Delete {{ event.title }} for good?
                  <button class="ac-textbtn ac-textbtn--danger" type="button" @click="deleteDraft">Yes, delete it</button>
                  <button class="ac-textbtn ac-textbtn--muted" type="button" @click="confirmDelete = false">Keep it</button>
                </template>
                <span v-if="deleteError" class="ac-error"><span class="ac-delete-error"> {{ deleteError }}</span></span>
              </p>
            </section>
            <div class="ac-editor-pagination">
              <button
                v-if="previousTab"
                class="ac-btn ac-btn--ghost"
                type="button"
                @click="navigateTab(previousTab.key)"
              >
                <span aria-hidden="true">←</span> Back
              </button>

              <span class="ac-editor-pagination__step">
                Step {{ activeTabIndex + 1 }} of {{ editorTabs.length }}
              </span>

              <button
                v-if="nextTab"
                class="ac-btn ac-btn--primary"
                type="button"
                @click="navigateTab(nextTab.key)"
              >
                Next: {{ nextTab.label }}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>

          <aside class="ac-setup__preview" aria-label="Preview">
            <div class="ac-phone">
              <iframe :key="previewKey" :src="previewUrl" title="Your camera design" tabindex="-1" inert></iframe>
            </div>
            <p class="ac-small ac-small--center">Updates as you make changes.</p>
          </aside>
        </div>
        <div class="ac-editor-mobilebar">
          <button class="ac-btn ac-btn--primary ac-btn--block" type="button" @click="openPreview">Preview camera</button>
        </div>
        <dialog ref="previewDialog" class="ac-editor-dialog" @close="previewOpen = false" aria-label="Camera design preview">
          <div class="ac-editor-dialog__head">
            <strong>Camera preview</strong>
            <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="closePreview">Close</button>
          </div>
          <div class="ac-phone">
            <iframe v-if="previewOpen" :key="previewKey" :src="previewUrl" title="Camera design preview" tabindex="-1" inert></iframe>
          </div>
          <p class="ac-small ac-small--center">{{ statusText }}</p>
        </dialog>
      </template>
    </main>
  </div>
</template>

<style scoped>
.ac-purchase-summary {
  margin: 24px 0;
  padding: 24px;
  border: 1px solid var(--ac-line);
  border-radius: 20px;
  background: #fff;
}
.ac-purchase-summary__label {
  margin: 0;
  color: var(--ac-muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: .14em;
}
.ac-purchase-summary .ac-golive__price strong {
  color: var(--ac-purple);
}
.ac-purchase-features {
  display: grid;
  gap: 12px;
  margin: 20px 0 0;
  padding: 20px 0 0;
  border-top: 1px solid var(--ac-line);
  list-style: none;
}
.ac-purchase-features li {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 14px;
}
.ac-purchase-features li::before {
  content: '✓';
  color: #1e7b3c;
  font-weight: 800;
}
.ac-purchase-secure {
  text-align: center;
  color: var(--ac-muted);
  font-size: 12px;
  margin-top: 14px;
}
.ac-purchase-pass {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--ac-line);
}
.ac-purchase-pass summary {
  cursor: pointer;
  color: var(--ac-purple);
  font-size: 14px;
  font-weight: 700;
}
.ac-activation {
  margin-bottom: 28px;
  background: #fff;
  border-color: rgba(116,55,255,.25);
}
.ac-activation__icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #eee7ff;
  color: var(--ac-purple);
  font-size: 26px;
  font-weight: 800;
  margin-bottom: 18px;
}
@media (max-width: 620px) {
  .ac-purchase-summary { padding: 18px; }
  .ac-golive .ac-btn--block {
    white-space: normal;
    min-height: 54px;
  }
  .ac-activation .ac-actions .ac-btn {
    width: 100%;
  }
}

.ac-editor-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 20px 0;
}
.ac-editor-pagination__step {
  flex: 1;
  color: var(--ac-muted);
  font-size: 13px;
  font-weight: 600;
}
.ac-editor-pagination .ac-btn {
  min-height: 48px;
}
@media (max-width: 620px) {
  .ac-editor-pagination__step {
    order: -1;
    flex: 0 0 100%;
    text-align: center;
  }
  .ac-editor-pagination .ac-btn--primary {
    flex: 1;
    padding-inline: 16px;
    white-space: normal;
  }
}

.ac-editor-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 28px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ac-line);
  overflow-x: auto;
  scrollbar-width: thin;
}
.ac-editor-tabs button {
  flex: 0 0 auto;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  padding: 12px 20px;
  min-height: 46px;
  color: var(--ac-muted);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.ac-editor-tabs button:hover {
  background: #eee7ff;
  color: var(--ac-purple);
}
.ac-editor-tabs button.is-active {
  background: var(--ac-purple);
  color: #fff;
}
.ac-editor .ac-setup__main {
  min-width: 0;
}
@media (max-width: 620px) {
  .ac-editor-tabs {
    gap: 4px;
    margin-bottom: 18px;
  }
  .ac-editor-tabs button {
    padding: 10px 14px;
    font-size: 13px;
  }
}

.ac-editor .ac-setup__preview iframe, .ac-editor-dialog iframe { pointer-events: none; }
.ac-editor-mobilebar { display: none; }
.ac-editor-dialog { width: min(100% - 24px, 420px); max-height: calc(100dvh - 24px); overflow: auto; border: 1px solid var(--ac-line); border-radius: 24px; background: var(--ac-bg); color: var(--ac-ink); padding: 20px; margin: auto; }
.ac-editor-dialog::backdrop { background: rgba(0,0,0,.55); }
.ac-editor-dialog__head { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px; }
@media (max-width: 1000px) {
  .ac-editor .ac-setup__preview { display:none; }
  .ac-editor { padding-bottom: 120px; }
  .ac-editor-mobilebar { display:block; position:fixed; bottom:0; left:0; right:0; z-index:20; background:var(--ac-bg); border-top:1px solid var(--ac-line); padding:12px 16px calc(12px + env(safe-area-inset-bottom)); }
}

/* Keep keyboard focus indicators inside the tab bounds. */
.ac-editor-tabs button:focus-visible {
  outline: 2px solid #7437ff;
  outline-offset: -4px;
}


.ac-checkout-pending {
  margin-top: 20px;
  padding: 18px;
  border: 1px solid #e1d7fa;
  background: #f5f0ff;
  border-radius: 14px;
}

.ac-checkout-pending strong {
  font-size: 14px;
}

.ac-checkout-pending .ac-small {
  margin: 8px 0 14px;
}

.ac-delete .ac-error,
.ac-delete [role="alert"] {
  display: block;
  margin-top: 10px;
  line-height: 1.5;
}


.ac-delete-error {
  display: block;
  margin-top: 12px;
  line-height: 1.6;
  font-size: 13px;
  color: #b42318;
}


/* Event title and URL spacing */
.ac-page__head--event .ac-event__host {
  margin-top: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

</style>

<style scoped>
.odc-promo-entry{display:grid;gap:12px;margin:18px 0;padding:16px;border:1px solid #e4dfeb;border-radius:16px;background:#faf8ff}
.odc-promo-actions{display:flex;flex-wrap:wrap;gap:8px}
.odc-promo-success{color:#5125b5;padding:12px;border-radius:12px;background:#eee7ff}
.odc-promo-success p{margin:5px 0 0;font-size:13px}
</style>
