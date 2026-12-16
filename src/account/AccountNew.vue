<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '@/composables/api.js'
import { THEME_CHOICES } from '@/builder/themeFields.js'
import BdDateField from '@/builder/BdDateField.vue'
import AccountHeader from './AccountHeader.vue'
import GuestPicker from './GuestPicker.vue'
import { loadPricing, money, quoteFor } from './useAccount.js'
import { slugify, addDays, localInputToIso, todayLocal } from './photos.js'
import '@/builder/builder.css'
import './account.css'

const router = useRouter()
const route = useRoute()
const appDomain = 'onlinedisposablecamera.co.uk'

const form = reactive({ theme: '', title: '', eventDate: '', slug: '', tierGuests: 50 })
const slugTouched = ref(false)
const slugState = reactive({ checking: false, available: null, reason: '' })
const busy = ref(false)
const defaultsReady=ref(false)
const galleryDefaults=ref({unlockDays:1,unlockTime:'09:00'})
const defaultsError=ref('')
const error = ref('')

watch(() => form.title, (title) => {
  if (!slugTouched.value) form.slug = slugify(title)
})

let slugTimer = null
watch(() => form.slug, (slug) => {
  clearTimeout(slugTimer)
  slugState.available = null
  slugState.reason = ''
  if (!slug) return
  slugState.checking = true
  slugTimer = setTimeout(async () => {
    try {
      const data = await apiRequest(`/api/account/slug-check?slug=${encodeURIComponent(slug)}`)
      // Ignore answers for an address they've since changed.
      if (slug !== form.slug) return
      slugState.available = data.available
      slugState.reason = data.reason
    } catch {
      if (slug === form.slug) slugState.available = null
    } finally {
      if (slug === form.slug) slugState.checking = false
    }
  }, 400)
})

function onSlugInput(e) {
  slugTouched.value = true
  form.slug = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')
}

const selectedTheme = computed(() => THEME_CHOICES.find((t) => t.key === form.theme))
const selectedQuote = computed(() => quoteFor(form.tierGuests))
const pastDate = computed(() => form.eventDate && form.eventDate < todayLocal())
const ready = computed(() => defaultsReady.value && form.theme && form.title.trim() && form.eventDate && !pastDate.value && form.slug && slugState.available === true && form.tierGuests)

async function create() {
  if(!defaultsReady.value)return
  error.value = ''
  if (!form.theme) return (error.value = 'Choose a design first.')
  if (!form.title.trim()) return (error.value = 'Give your event a name.')
  if (!form.eventDate) return (error.value = 'Choose the date of your event.')
  if (pastDate.value) return (error.value = 'That date is in the past.')
  if (slugState.available === false) return (error.value = slugState.reason || 'Choose another address.')
  busy.value = true
  try {
    const data = await apiRequest('/api/account/events', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        title: form.title.trim(),
        // The gallery opens at 9am the morning after. They can change it next.
        galleryUnlockAt: localInputToIso(`${addDays(form.eventDate, galleryDefaults.value.unlockDays)}T${galleryDefaults.value.unlockTime}`),
      }),
    })
    router.replace(`/events/${data.event.slug}`)
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}

// Links from the marketing site can choose the theme and guests: /events/new?theme=soft-film&guests=100
const fromLink = { theme: String(route.query.theme || ''), guests: Number(route.query.guests) }
if (THEME_CHOICES.some((t) => t.key === fromLink.theme)) form.theme = fromLink.theme
if ([25, 50, 100, 175, 250].includes(fromLink.guests)) form.tierGuests = fromLink.guests

onMounted(async()=>{
 loadPricing().catch(()=>{})
 try{
  const {defaults:d}=await apiRequest('/api/account/event-defaults')
  if(!form.theme&&!THEME_CHOICES.some(t=>t.key===fromLink.theme))form.theme=d.theme
  if(form.tierGuests===50&&![25,50,100,175,250].includes(fromLink.guests))form.tierGuests=d.tierGuests
  galleryDefaults.value={unlockDays:d.unlockDays,unlockTime:d.unlockTime}
 }catch{defaultsError.value='Could not load event preferences. Standard defaults will be used.'}
 finally{defaultsReady.value=true}
})
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-page ac-page--form ac-create">
      <RouterLink class="ac-back" to="/"><span aria-hidden="true">←</span> Your events</RouterLink>
      <p class="ac-kicker">NEW EVENT</p><p v-if="!defaultsReady" class="ac-small" role="status">Loading event preferences…</p><p v-if="defaultsError" class="ac-note">{{defaultsError}}</p>
      <h1 class="ac-h1">Create your event</h1>
      <p class="ac-lead">It takes a minute. You can try the camera yourself before you pay&nbsp;anything.</p>

      <form class="ac-steps" novalidate @submit.prevent="create">
        <section class="ac-card ac-step">
          <p class="ac-step__num">1</p>
          <h2 class="ac-h3">Choose a design</h2>
          <p class="ac-small ac-small--tight">Choose a starting point. You can personalise the photos and wording before going live.</p>
          <div class="ac-themes ac-create__themes">
            <button
              v-for="t in THEME_CHOICES"
              :key="t.key"
              type="button"
              class="ac-theme"
              :class="{ 'ac-theme--on': form.theme === t.key }"
              :aria-pressed="form.theme === t.key"
              @click="form.theme = t.key"
            >
              <span class="ac-create__art" :class="`ac-create__art--${t.key}`" aria-hidden="true">
                <span class="ac-create__phone">
                  <span class="ac-create__preview-title">{{ t.key === 'classic-editorial' ? 'Emma & Josh' : t.key === 'soft-film' ? 'Summer Party' : 'THE PARTY' }}</span>
                  <span class="ac-create__preview-date">18 · 12 · 26</span>
                  <span class="ac-create__picture"><i></i><i></i></span>
                  <span class="ac-create__preview-copy">{{ t.key === 'classic-editorial' ? 'WELCOME' : t.key === 'soft-film' ? 'TAKE THE MOMENT' : 'THE NIGHT IS YOURS' }}</span>
                  <span class="ac-create__preview-cta">LET’S TAKE PHOTOS</span>
                </span>
              </span>
              <span class="ac-create__theme-info">
                <strong>{{ t.label }}</strong>
                <small>{{ t.bestFor }}</small>
                <span class="ac-create__selection">{{ form.theme === t.key ? '✓ Selected' : 'Select design' }}</span>
              </span>
            </button>
          </div>
          <a class="ac-create__bespoke" href="https://onlinedisposablecamera.co.uk/#contact">
            <span><strong>Want something unique?</strong><small>Enquire about a bespoke camera design.</small></span>
            <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section class="ac-card ac-step">
          <p class="ac-step__num">2</p>
          <h2 class="ac-h3">About your event</h2>
          <div class="ac-fields">
            <label class="ac-field">
              <span>EVENT NAME</span>
              <input v-model="form.title" maxlength="80" placeholder="Emma & Josh" autocomplete="off" />
              <small>Shown to your guests on the camera.</small>
            </label>
            <div class="ac-field">
              <span>DATE</span>
              <BdDateField v-model="form.eventDate" prevent-past :min-date="todayLocal()" placeholder="Choose the date" />
              <p v-if="pastDate" class="ac-error">That date is in the past.</p>
            </div>
            <label class="ac-field">
              <span>YOUR LINK</span>
              <span class="ac-address" :class="{ 'ac-address--bad': slugState.available === false }">
                <input :value="form.slug" maxlength="40" placeholder="emma-and-josh" autocomplete="off" spellcheck="false" @input="onSlugInput" />
                <em>.{{ appDomain }}</em>
              </span>
              <small v-if="!form.slug">Your guests scan a QR code that opens this link.</small>
              <small v-else-if="slugState.checking">Checking…</small>
              <small v-else-if="slugState.available" class="ac-ok">Available. This can’t change once you go live, because it’s on your QR&nbsp;code.</small>
              <small v-else-if="slugState.available === false" class="ac-error">{{ slugState.reason }}</small>
            </label>
          </div>
        </section>

        <section class="ac-card ac-step">
          <p class="ac-step__num">3</p>
          <h2 class="ac-h3">How many guests?</h2>
          <p class="ac-small ac-small--tight">A rough guess is fine. Nobody is ever turned away: if more people join, I’ll let you know so you can&nbsp;upgrade.</p>
          <GuestPicker v-model="form.tierGuests" />
        </section>

        <div class="ac-card ac-submit ac-create__summary">
          <div class="ac-create__summary-head">
            <div>
              <h2 class="ac-h3">Your event summary</h2>
              <p class="ac-small ac-small--tight">{{ selectedTheme?.label || 'Choose a design' }} · Up to {{ form.tierGuests }} guests</p>
            </div>
            <div v-if="selectedQuote" class="ac-create__price">
              <strong>{{ selectedQuote.includedInPass ? 'Included' : money(selectedQuote.payPence) }}</strong>
              <small>{{ selectedQuote.includedInPass ? 'With your yearly pass' : 'Due when you go live' }}</small>
            </div>
          </div>
          <p v-if="error" class="ac-error" role="alert">{{ error }}</p>
          <button class="ac-btn ac-btn--primary ac-btn--wide" type="submit" :disabled="busy || !ready">
            {{ busy ? 'Creating…' : 'Create and try it out' }} <span v-if="!busy" aria-hidden="true">→</span>
          </button>
          <p class="ac-small ac-small--tight">Try your camera for free. You won’t pay anything yet.</p>
        </div>
      </form>
    </main>
  </div>
</template>
