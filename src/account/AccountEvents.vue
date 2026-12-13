<script setup>
import { computed, onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import { longDate } from '@/composables/eventFormat.js'
import { themeLabel } from '@/builder/themeFields.js'
import AccountHeader from './AccountHeader.vue'
import PassCard from './PassCard.vue'
import FounderOverview from './FounderOverview.vue'
import { account, pricing, loadPricing, waitUntil, clearQuery } from './useAccount.js'
import { useRoute } from 'vue-router'
import './account.css'

const route = useRoute()
const passArriving = ref(false)
const loading = ref(true)
const error = ref('')
const events = ref([])
const filter = ref('all')
const filters = computed(() => [
  { key: 'all', label: 'All events', count: events.value.length },
  { key: 'live', label: 'Live', count: events.value.filter(e => e.status === 'live').length },
  { key: 'draft', label: 'Drafts', count: events.value.filter(e => e.status === 'draft').length },
  { key: 'past', label: 'Closed', count: events.value.filter(e => ['closed', 'deleted'].includes(e.status)).length },
])
const visibleEvents = computed(() => events.value.filter(e =>
  filter.value === 'all' || (filter.value === 'past' ? ['closed', 'deleted'].includes(e.status) : e.status === filter.value)
))
const coverThemes = ['classic-editorial', 'soft-film', 'after-dark']
function coverTheme(event) {
  return coverThemes.includes(event.theme) ? event.theme : 'bespoke'
}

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

    <main class="ac-wrap ac-page ac-dashboard">
      <div class="ac-page__head">
        <div>
          <p class="ac-kicker">{{ firstName() ? `HI ${firstName().toUpperCase()}` : 'YOUR ACCOUNT' }}</p>
          <h1 class="ac-h1 ac-h1--big">Your events</h1>
          <p class="ac-lead">Create, manage and relive your favourite moments.</p>
        </div>
        <RouterLink class="ac-btn ac-btn--primary" to="/events/new">Create an event <span aria-hidden="true">→</span></RouterLink>
      </div>

      <FounderOverview v-if="!loading && !error && pricing?.founderAdmin" />

      <p v-if="passArriving" class="ac-banner" role="status">Thanks for getting the yearly pass. Setting it up…</p>
      <p v-if="loading" class="ac-lead">Loading your events…</p>
      <p v-else-if="error" class="ac-error" role="alert">{{ error }}</p>

      <template v-else>
        <div v-if="events.length" class="ac-dashboard__filters" role="group" aria-label="Filter events">
          <button v-for="item in filters" :key="item.key" type="button"
            :class="{ 'is-active': filter === item.key }" :aria-pressed="filter === item.key"
            @click="filter = item.key">{{ item.label }} <span>{{ item.count }}</span></button>
        </div>
        <div v-if="events.length && !visibleEvents.length" class="ac-card ac-filter-empty">
          <h2 class="ac-h2">No events here yet</h2>
          <p class="ac-lead">Choose another filter to see your events.</p>
          <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="filter = 'all'">View all events</button>
        </div>
        <div class="ac-events">
        <RouterLink v-if="!events.length" class="ac-card ac-new-card" to="/events/new">
          <span class="ac-new-card__plus" aria-hidden="true">+</span>
          <h2 class="ac-h2">Create your first event</h2>
          <p class="ac-lead">Pick a design, add your details and try the camera yourself. You only pay when you’re ready to go&nbsp;live.</p>
        </RouterLink>

        <article v-for="event in visibleEvents" :key="event.slug" class="ac-card ac-event">
          <div class="ac-event__cover" :class="`ac-event__cover--${coverTheme(event)}`" aria-hidden="true">
            <span class="ac-event__cover-label">DISPOSABLE CAMERA</span>
            <span class="ac-event__cover-title">{{ event.title }}</span>
            <span class="ac-event__cover-theme">{{ themeLabel(event.theme) }}</span>
          </div>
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
      </template>

      <PassCard v-if="!loading && !error" class="ac-pass--page" />
    </main>
  </div>
</template>
