<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '@/composables/api.js'
import AccountHeader from './AccountHeader.vue'
import { loadAccount } from './useAccount.js'
import './account.css'

const route = useRoute()
const router = useRouter()

const email = ref('')
const sending = ref(false)
const sentTo = ref('')
const error = ref('')

const next = typeof route.query.next === 'string' ? route.query.next : ''
const expired = route.query.reason === 'expired'

onMounted(async () => {
  // Already signed in: carry on.
  if (await loadAccount()) {
    if (/^https:\/\//.test(next)) window.location.href = next
    else router.replace(next || '/')
  }
})

async function send() {
  error.value = ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) {
    error.value = 'Please enter a valid email address.'
    return
  }
  sending.value = true
  try {
    const data = await apiRequest('/api/account/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.value.trim(), next }),
    })
    sentTo.value = data.email
  } catch (err) {
    error.value = err.message
  } finally {
    sending.value = false
  }
}

function useDifferent() {
  sentTo.value = ''
  email.value = ''
}
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-center">
      <section v-if="!sentTo" class="ac-card ac-card--narrow">
        <p class="ac-kicker">YOUR ACCOUNT</p>
        <h1 class="ac-h1">Sign in or create an account</h1>
        <p class="ac-lead">Enter your email and I’ll send you a link to sign in. No password&nbsp;needed.</p>
        <p v-if="expired" class="ac-note">That link has expired. Enter your email for a fresh&nbsp;one.</p>

        <form class="ac-form" novalidate @submit.prevent="send">
          <label class="ac-field">
            <span>EMAIL ADDRESS</span>
            <input v-model="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" required />
          </label>
          <p v-if="error" class="ac-error" role="alert">{{ error }}</p>
          <button class="ac-btn ac-btn--primary ac-btn--block" type="submit" :disabled="sending">
            {{ sending ? 'Sending…' : 'Email me a link' }}
          </button>
        </form>

        <p class="ac-small">New here? The same link creates your account, so you can start making your event straight&nbsp;away.</p>
      </section>

      <section v-else class="ac-card ac-card--narrow">
        <p class="ac-kicker">CHECK YOUR EMAIL</p>
        <h1 class="ac-h1">Your link is on its way</h1>
        <p class="ac-lead">I’ve sent a sign-in link to <strong>{{ sentTo }}</strong>. It works once and expires in 20&nbsp;minutes.</p>
        <p class="ac-small">Can’t see it? Check your junk folder, or send it&nbsp;again.</p>
        <div class="ac-actions">
          <button class="ac-btn ac-btn--primary" type="button" :disabled="sending" @click="send">{{ sending ? 'Sending…' : 'Send it again' }}</button>
          <button class="ac-btn ac-btn--ghost" type="button" @click="useDifferent">Use a different email</button>
        </div>
      </section>
    </main>
  </div>
</template>
