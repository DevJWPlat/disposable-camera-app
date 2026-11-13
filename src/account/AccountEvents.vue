<script setup>
import { onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import { longDate } from '@/composables/eventFormat.js'
import { themeLabel } from '@/builder/themeFields.js'
import AccountHeader from './AccountHeader.vue'
import PassCard from './PassCard.vue'
import { account, loadPricing, waitUntil, clearQuery } from './useAccount.js'
import { useRoute } from 'vue-router'
import './account.css'

const route = useRoute()
const passArriving = ref(false)
const loading = ref(true)
const error = ref('')
const events = ref([])

const STATUS = {
  live: { label: 'Live', cls: 'ac-chip--live' },
  draft: { label: 'Draft', cls: 'ac-chip--draft' },
  closed: { label: 'Closed', cls: 'ac-chip--closed' },
  deleted: { label: 'Photos deleted', cls: 'ac-chip--closed' },
}

function chip(event) {
  return STATUS[event.status] || STATUS.live
}

function firstName() {
  const name = (account.value?.name || '').trim()
  return name ? name.split(/\s+/)[0] : ''
}

onMounted(async () => {
  try {
    const [list] = await Promise.all([apiRequest('/api/account/events'), loadPricing({ force: true })])
    events.value = list.events
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
  // Back from buying the pass: wait for Stripe to confirm it.
  if (route.query.pass) {
    passArriving.value = true
    clearQuery()
    await waitUntil(() => loadPricing({ force: true }), (p) => p.pass.active)
    passArriving.value = false
  }
})
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-page">
      <div class="ac-page__head">
        <div>
          <p class="ac-kicker">{{ firstName() ? `HI ${firstName().toUpperCase()}` : 'YOUR ACCOUNT' }}</p>
          <h1 class="ac-h1 ac-h1--big">Your events</h1>
        </div>
        <RouterLink class="ac-btn ac-btn--primary" to="/events/new">Create an event <span aria-hidden="true">→</span></RouterLink>
      </div>

      <p v-if="passArriving" class="ac-banner" role="status">Thanks for getting the yearly pass. Setting it up…</p>
      <p v-if="loading" class="ac-lead">Loading your events…</p>
      <p v-else-if="error" class="ac-error" role="alert">{{ error }}</p>

      <div v-else class="ac-events">
        <RouterLink v-if="!events.length" class="ac-card ac-new-card" to="/events/new">
          <span class="ac-new-card__plus" aria-hidden="true">+</span>
          <h2 class="ac-h2">Create your first event</h2>
          <p class="ac-lead">Pick a design, add your details and try the camera yourself. You only pay when you’re ready to go&nbsp;live.</p>
        </RouterLink>

        <article v-for="event in events" :key="event.slug" class="ac-card ac-event">
          <div class="ac-event__top">
            <span class="ac-chip" :class="chip(event).cls">{{ chip(event).label }}</span>
            <span class="ac-event__role">{{ event.role === 'owner' ? 'Owner' : 'Organiser' }}</span>
          </div>
          <h2 class="ac-event__title">{{ event.title }}</h2>
          <p class="ac-event__meta">{{ longDate(event.eventDate) }} · {{ themeLabel(event.theme) }}</p>
          <p class="ac-event__host">{{ event.host }}</p>

          <p v-if="event.status === 'draft'" class="ac-event__draft">Not live yet. Try the camera, then go live when you’re&nbsp;ready.</p>
          <dl v-else class="ac-event__stats">
            <div><dt>Guests</dt><dd>{{ event.guests }}</dd></div>
            <div><dt>Photos</dt><dd>{{ event.photos }}</dd></div>
            <div v-if="event.storageUntil"><dt>Kept until</dt><dd>{{ longDate(event.storageUntil) }}</dd></div>
          </dl>

          <div v-if="event.status === 'draft'" class="ac-actions">
            <RouterLink class="ac-btn ac-btn--primary" :to="`/events/${event.slug}`">Continue setting up</RouterLink>
          </div>
          <div v-else-if="event.status !== 'deleted'" class="ac-actions">
            <a class="ac-btn ac-btn--primary" :href="`https://${event.host}/admin`">Open dashboard</a>
            <RouterLink class="ac-link" :to="`/events/${event.slug}`">Edit event</RouterLink>
          </div>
        </article>
      </div>

      <PassCard v-if="!loading && !error" class="ac-pass--page" />
    </main>
  </div>
</template>
