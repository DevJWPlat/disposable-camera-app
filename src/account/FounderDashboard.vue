<script setup>
import { onMounted, ref } from 'vue'
import { apiRequest } from '@/composables/api.js'
import AccountHeader from './AccountHeader.vue'
import FounderOverview from './FounderOverview.vue'
import FounderPromotions from './FounderPromotions.vue'
import './account.css'

const authorised = ref(false)
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  try {
    await apiRequest('/api/account/founder/overview?range=7')
    authorised.value = true
  } catch {
    error.value = 'Founder access is unavailable for this account.'
  } finally {
    loading.value = false
  }
})

const sections = [
  { name: 'Customers', text: 'Search and manage customer accounts.' },
  { name: 'All events', text: 'View cameras across your platform.' },
  { name: 'Subscriptions', text: 'Monitor passes and renewals.' },
  { name: 'Storage', text: 'Monitor photos and gallery retention.' },
  { name: 'Reports', text: 'Review business performance.' },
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

      <template v-else>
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
        <FounderPromotions />

        <h2 class="ac-h2">Business management</h2>
        <div class="founder-sections">
          <article
            v-for="section in sections"
            :key="section.name"
            class="ac-card founder-section"
          >
            <span class="founder-coming">Coming soon</span>
            <h3>{{ section.name }}</h3>
            <p>{{ section.text }}</p>
          </article>
        </div>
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
</style>
