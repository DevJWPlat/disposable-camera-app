<script setup>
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

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const event = ref(null)
const previewKey = ref(0)
const uploads = reactive({})
const form = reactive({ theme: '', title: '', eventDate: '', galleryUnlockLocal: '', tierGuests: 50, settings: {} })

const themeName = () => (event.value?.bespoke ? 'Custom design' : themeLabel(form.theme))
const isDraft = computed(() => event.value?.status === 'draft')
const isOwner = computed(() => event.value?.role === 'owner')
const fields = computed(() => (event.value?.bespoke ? [] : THEME_FIELDS[form.theme] || []))
const cameraUrl = computed(() => (event.value ? `https://${event.value.host}/` : ''))
const previewUrl = computed(() => `${cameraUrl.value}?preview=${previewKey.value}`)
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
  if (inFlight) await inFlight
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
const fieldValue = (path) => getPath(form.settings, path) ?? ''
const setField = (path, value) => setPath(form.settings, path, value)
function photoUrl(path) {
  const name = getPath(form.settings, path)
  return name && event.value ? `https://${event.value.host}/api/event/image/${encodeURIComponent(name)}` : ''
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
const payBusy = ref(false)
const payMessage = ref('')
async function goLive() {
  await saveNow()
  payBusy.value = true
  payMessage.value = ''
  try {
    if (quote.value?.includedInPass) {
      const data = await apiRequest(`/api/account/events/${event.value.slug}/go-live`, { method: 'POST', body: '{}' })
      loadEvent(data.event)
      lastSaved = JSON.stringify(payload())
      previewKey.value++
    } else {
      const data = await apiRequest(`/api/account/events/${event.value.slug}/checkout`, { method: 'POST', body: '{}' })
      // Off to Stripe's payment page; they come back to ?paid=1.
      window.location.href = data.url
      return
    }
  } catch (err) {
    payMessage.value = err.message
  }
  payBusy.value = false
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

    <main class="ac-wrap ac-page">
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

        <p v-if="returning === 'paid'" class="ac-banner" role="status">Payment received, thank you. Putting your camera live…</p>
        <p v-else-if="returning === 'pass'" class="ac-banner" role="status">Thanks for getting the yearly pass. Setting it up…</p>
        <p v-else-if="returning === 'slow'" class="ac-banner ac-banner--warn" role="status">Your payment went through, but it’s taking a little longer than usual to confirm. Your camera will go live in a few minutes, and I’ll email you when it does.</p>
        <p v-else-if="justWentLive" class="ac-banner ac-banner--good" role="status">Your camera is live. I’ve emailed you the link, and your guests can start taking photos.</p>

        <div class="ac-setup">
          <div class="ac-setup__main">
            <!-- Live: the essentials first -->
            <section v-if="!isDraft" class="ac-card ac-section">
              <h2 class="ac-h3">Your camera is live</h2>
              <p class="ac-small ac-small--tight">Guests scan your QR code or open {{ event.host }}.<template v-if="event.galleryUnlockAt"> Your gallery opens on {{ longDateTime(event.galleryUnlockAt) }}.</template></p>
              <dl class="ac-event__stats">
                <div><dt>Guests</dt><dd>{{ event.guests }}<small v-if="event.tierGuests"> of {{ event.tierGuests }}</small></dd></div>
                <div><dt>Photos</dt><dd>{{ event.photos }}</dd></div>
              </dl>
              <p v-if="overBooked" class="ac-note">More guests have joined than you booked for. Nobody is turned away, but get in touch and I’ll upgrade you to the right&nbsp;size.</p>
              <div class="ac-actions">
                <a class="ac-btn ac-btn--primary" :href="`${cameraUrl}admin`">Open dashboard</a>
                <a class="ac-link" :href="cameraUrl" target="_blank" rel="noopener">View camera <span aria-hidden="true">↗</span></a>
              </div>
            </section>

            <!-- Draft: try it -->
            <section v-if="isDraft" class="ac-card ac-section">
              <h2 class="ac-h3">Try it on your phone</h2>
              <p class="ac-small ac-small--tight">Open your camera and take up to {{ event.previewShots }} test photos, just like a guest would. Test photos are never saved and don’t count as&nbsp;guests.</p>
              <div class="ac-linkbox">
                <span>{{ event.host }}</span>
                <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
                <a class="ac-btn ac-btn--primary ac-btn--small" :href="cameraUrl" target="_blank" rel="noopener">Open</a>
              </div>
              <p class="ac-small">
                Used all your test shots?
                <button class="ac-textbtn" type="button" :disabled="resetState === 'busy'" @click="resetPreview">Start the test again</button>
                <span v-if="resetState === 'done'" class="ac-ok"> Done. Reload the camera for a fresh&nbsp;roll.</span>
                <span v-else-if="resetState && resetState !== 'busy'" class="ac-error"> {{ resetState }}</span>
              </p>
            </section>

            <section class="ac-card ac-section">
              <h2 class="ac-h3">Design</h2>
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
                      <span>{{ field.label.toUpperCase() }}</span>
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
                      <span>{{ field.label.toUpperCase() }}</span>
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

            <section class="ac-card ac-section">
              <h2 class="ac-h3">Details</h2>
              <div class="ac-fields">
                <label class="ac-field">
                  <span>EVENT NAME</span>
                  <input v-model="form.title" maxlength="80" />
                </label>
                <div class="ac-fields ac-fields--2">
                  <div class="ac-field">
                    <span>DATE</span>
                    <BdDateField v-model="form.eventDate" />
                  </div>
                  <div class="ac-field">
                    <span>GALLERY OPENS</span>
                    <BdDateField v-model="form.galleryUnlockLocal" with-time placeholder="Choose a date and time" />
                    <small>Photos stay a surprise until then, even for&nbsp;you.</small>
                    <p v-if="unlockWarning" class="ac-error">{{ unlockWarning }}</p>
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

            <!-- Draft: go live -->
            <section v-if="isDraft" class="ac-card ac-section ac-golive">
              <h2 class="ac-h3">Go live</h2>
              <template v-if="!isOwner">
                <p class="ac-small ac-small--tight">The person who created this event puts it live when they’re&nbsp;ready.</p>
              </template>
              <template v-else-if="quote">
                <div class="ac-golive__row">
                  <div>
                    <p class="ac-golive__what">Up to {{ quote.guests }} guests · {{ themeName() }}</p>
                    <p class="ac-small ac-small--tight">25 photos per guest, a private gallery for you, and everything kept for three&nbsp;months.</p>
                  </div>
                  <p class="ac-golive__price">
                    <template v-if="quote.includedInPass"><strong>£0</strong><span>with your pass</span></template>
                    <template v-else><strong>{{ money(quote.payPence) }}</strong><span>{{ quote.payPence < quote.fullPence ? 'with your pass' : 'one-off' }}</span></template>
                  </p>
                </div>
                <button class="ac-btn ac-btn--primary ac-btn--block" type="button" :disabled="payBusy" @click="goLive">
                  {{ payBusy ? 'One moment…' : quote.includedInPass ? 'Go live' : `Pay ${money(quote.payPence)} and go live` }}
                </button>
                <p v-if="payMessage" class="ac-note" role="status">{{ payMessage }}</p>
                <PassCard :quote="quote" compact />
              </template>
              <p class="ac-delete">
                <button v-if="!confirmDelete" class="ac-textbtn ac-textbtn--muted" type="button" @click="confirmDelete = true">Delete this draft</button>
                <template v-else>
                  Delete {{ event.title }} for good?
                  <button class="ac-textbtn ac-textbtn--danger" type="button" @click="deleteDraft">Yes, delete it</button>
                  <button class="ac-textbtn ac-textbtn--muted" type="button" @click="confirmDelete = false">Keep it</button>
                </template>
                <span v-if="deleteError" class="ac-error"> {{ deleteError }}</span>
              </p>
            </section>
          </div>

          <aside class="ac-setup__preview" aria-label="Preview">
            <div class="ac-phone">
              <iframe :key="previewKey" :src="previewUrl" title="Your camera" loading="lazy"></iframe>
            </div>
            <p class="ac-small ac-small--center">Updates as you make changes.</p>
          </aside>
        </div>
      </template>
    </main>
  </div>
</template>
