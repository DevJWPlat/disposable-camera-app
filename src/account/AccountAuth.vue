<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '@/composables/api.js'
import AccountHeader from './AccountHeader.vue'
import { setAccount } from './useAccount.js'
import './account.css'

const route = useRoute()
const router = useRouter()
const error = ref('')

// The token is sent by POST from this page, never used by just opening the
// link, so email scanners that preview links can't use it up.
onMounted(async () => {
  const token = typeof route.query.token === 'string' ? route.query.token : ''
  // Take the token out of the address bar and browser history straight away.
  window.history.replaceState(null, '', '/auth')
  if (!token) {
    error.value = 'This sign-in link isn’t complete. Please request a new one.'
    return
  }
  try {
    const data = await apiRequest('/api/account/verify', { method: 'POST', body: JSON.stringify({ token }) })
    setAccount(data.account)
    if (/^https:\/\//.test(data.next)) window.location.replace(data.next)
    else router.replace(data.next || '/')
  } catch (err) {
    error.value = err.message
  }
})
</script>

<template>
  <div class="ac">
    <AccountHeader />
    <main class="ac-wrap ac-center ac-auth-feedback">
      <section class="ac-card ac-card--narrow">
        <template v-if="!error">
          <div class="ac-auth-spinner" aria-hidden="true"></div>
          <p class="ac-kicker">ONE MOMENT</p>
          <h1 class="ac-h1">Signing you in…</h1>
          <p class="ac-lead" role="status">
            Securely connecting to your account.
          </p>
        </template>
        <template v-else>
          <p class="ac-kicker">SIGN IN</p>
          <h1 class="ac-h1">That link didn’t work</h1>
          <p class="ac-lead">{{ error }} Links work once and expire after 20&nbsp;minutes.</p>
          <div class="ac-actions">
            <RouterLink class="ac-btn ac-btn--primary" to="/sign-in">Send me a new link</RouterLink>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>
