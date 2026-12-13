<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { account } from './useAccount.js'
import { apiRequest } from '@/composables/api.js'
import AccountHeader from './AccountHeader.vue'
import FounderOverview from './FounderOverview.vue'
import FounderEvents from './FounderEvents.vue'
import FounderCustomers from './FounderCustomers.vue'
import FounderPromotions from './FounderPromotions.vue'
import './account.css'

const authorised = ref(false)
const loading = ref(true)
const error = ref('')

const route = useRoute()
const section = computed(() => route.meta.founderSection || 'overview')

watch(() => [account.value?.email, route.fullPath], async (_, __, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  authorised.value = false
  loading.value = true
  error.value = ''
  try {
    const result = await apiRequest('/api/account/founder/access')
    if (!cancelled) {
      authorised.value = result.founderAdmin === true
      if (!authorised.value) error.value = 'Founder access is unavailable for this account.'
    }
  } catch {
    if (!cancelled) error.value = 'Could not check founder access. Please refresh.'
  } finally {
    if (!cancelled) loading.value = false
  }
}, { immediate: true })

const sections = [
  { name: 'Customers', text: 'Search and review registered accounts.', to: '/founder/customers' },
  { name: 'All events', text: 'View cameras across your platform.', to: '/founder/events' },
  { name: 'Promotional codes', text: 'Create and manage customer offers.', to: '/founder/promotions' },
  { name: 'Subscriptions', text: 'Monitor passes and renewals.' },
  { name: 'Storage', text: 'Monitor photos and gallery retention.' },
  { name: 'Reports', text: 'Review business performance.' },
  { name: 'Team & permissions', text: 'Manage staff access and account benefits.' },
  { name: 'Settings', text: 'Manage business preferences.' },
]
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-page">
      <p v-if="loading" role="status">Checking founder access…</p>

      <div v-else-if="!authorised" class="ac-card">
        <h1 class="ac-h2">Founder access</h1>
        <p class="ac-error" role="alert">{{ error }}</p>
        <RouterLink class="ac-btn ac-btn--primary" to="/">
          Back to my events
        </RouterLink>
      </div>

      <template v-else-if="section === 'overview'">
        <div class="ac-page__head">
          <div>
            <p class="ac-kicker">PRIVATE ADMINISTRATION</p>
            <h1 class="ac-h1 ac-h1--big">Founder dashboard</h1>
            <p class="ac-lead">Manage and grow your business.</p>
          </div>
          <RouterLink class="ac-btn ac-btn--ghost" to="/">
            Back to my events
          </RouterLink>
        </div>

        <FounderOverview />

        <h2 class="ac-h2">Business management</h2>
        <div class="founder-sections">
          <template v-for="item in sections" :key="item.name">
            <RouterLink v-if="item.to" :to="item.to" class="ac-card founder-section founder-link">
              <span class="founder-open">Open <span aria-hidden="true">↗</span></span>
              <h3>{{ item.name }}</h3>
              <p>{{ item.text }}</p>
            </RouterLink>
            <article v-else class="ac-card founder-section">
              <span class="founder-coming">Coming soon</span>
              <h3>{{ item.name }}</h3>
              <p>{{ item.text }}</p>
            </article>
          </template>
        </div>
      </template>
      <template v-else>
        <div class="founder-back">
          <RouterLink class="ac-btn ac-btn--ghost" to="/founder">
            <span aria-hidden="true">←</span> Back to founder dashboard
          </RouterLink>
        </div>
        <FounderCustomers v-if="section === 'customers'" />
        <FounderPromotions v-else-if="section === 'promotions'" />
        <FounderEvents v-else-if="section === 'events'" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.founder-sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  margin-top: 20px;
}
.founder-section {
  padding: 24px;
}
.founder-section h3 {
  margin: 14px 0 8px;
  font-size: 19px;
}
.founder-section p {
  color: #5f5b56;
  font-size: 14px;
  line-height: 1.5;
}
.founder-coming {
  display: inline-block;
  background: #eee8fa;
  color: #6330ce;
  border-radius: 20px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
}
 .founder-link {
  display: block;
  color: inherit;
  text-decoration: none;
  transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease;
}
.founder-link:hover {
  border-color: #7437ff;
  box-shadow: 0 8px 24px rgba(116,55,255,.10);
  transform: translateY(-2px);
}
.founder-link:focus-visible {
  outline: 3px solid #7437ff;
  outline-offset: 3px;
}
.founder-open {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #6330ce;
  font-size: 12px;
  font-weight: 700;
}
.founder-back { margin: 12px 0 20px; }
@media (prefers-reduced-motion: reduce) {
  .founder-link { transition: none; }
  .founder-link:hover { transform: none; }
}
</style>
