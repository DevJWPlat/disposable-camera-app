<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '@/composables/api.js'
import { THEME_CHOICES } from '@/builder/themeFields.js'
import BdDateField from '@/builder/BdDateField.vue'
import AccountHeader from './AccountHeader.vue'
import GuestPicker from './GuestPicker.vue'
import { loadPricing } from './useAccount.js'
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

const pastDate = computed(() => form.eventDate && form.eventDate < todayLocal())
const ready = computed(() => form.theme && form.title.trim() && form.eventDate && !pastDate.value && form.slug && slugState.available === true && form.tierGuests)

async function create() {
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
        galleryUnlockAt: localInputToIso(`${addDays(form.eventDate, 1)}T09:00`),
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

onMounted(() => loadPricing().catch(() => {}))
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-page ac-page--form">
      <RouterLink class="ac-back" to="/"><span aria-hidden="true">←</span> Your events</RouterLink>
      <p class="ac-kicker">NEW EVENT</p>
      <h1 class="ac-h1">Create your event</h1>
      <p class="ac-lead">It takes a minute. You can try the camera yourself before you pay&nbsp;anything.</p>

      <form class="ac-steps" novalidate @submit.prevent="create">
        <section class="ac-card ac-step">
          <p class="ac-step__num">1</p>
          <h2 class="ac-h3">Choose a design</h2>
          <p class="ac-small ac-small--tight">You can change it later, and add your own photos and wording.</p>
          <div class="ac-themes">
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
              <BdDateField v-model="form.eventDate" placeholder="Choose the date" />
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

        <div class="ac-submit">
          <p v-if="error" class="ac-error" role="alert">{{ error }}</p>
          <button class="ac-btn ac-btn--primary ac-btn--wide" type="submit" :disabled="busy || !ready">
            {{ busy ? 'Creating…' : 'Create and try it out' }} <span v-if="!busy" aria-hidden="true">→</span>
          </button>
          <p class="ac-small ac-small--tight">You won’t pay anything yet.</p>
        </div>
      </form>
    </main>
  </div>
</template>
