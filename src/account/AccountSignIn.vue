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
  error.value = ''
}
</script>

<template>
  <div class="ac">
    <AccountHeader />

    <main class="ac-wrap ac-center ac-auth-page">
      <div class="ac-auth-intro">
        <p class="ac-kicker">CAPTURE THE MOMENT</p>
        <h1 class="ac-h1 ac-h1--big">Let's get snapping.</h1>
        <p class="ac-lead">
          Create your own disposable camera and capture
          memories through the eyes of your guests.
        </p>
      </div>
      <section v-if="!sentTo" class="ac-card ac-card--narrow">
        <p class="ac-kicker">YOUR ACCOUNT</p>
        <h2 class="ac-h1">Sign in or create an account</h2>
        <p class="ac-lead">Enter your email and I’ll send you a link to sign in. No password&nbsp;needed.</p>
        <p v-if="expired" class="ac-note">That link has expired. Enter your email for a fresh&nbsp;one.</p>

        <form class="ac-form" novalidate @submit.prevent="send">
          <label class="ac-field">
            <span>EMAIL ADDRESS</span>
            <input v-model="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" required />
          </label>
          <p v-if="error" class="ac-error" role="alert">{{ error }}</p>
          <button class="ac-btn ac-btn--primary ac-btn--block" type="submit" :disabled="sending">
            {{ sending ? 'Sending…' : 'Continue with email →' }}
          </button>
        </form>

        <p class="ac-small">New here? The same link creates your account, so you can start making your event straight&nbsp;away.</p>
      </section>

      <section v-else class="ac-card ac-card--narrow">
        <div class="ac-auth-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="1.7"
            stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="3"/>
            <path d="m3 7 9 6 9-6"/>
          </svg>
        </div>
        <p class="ac-kicker">CHECK YOUR EMAIL</p>
        <h2 class="ac-h1">Your link is on its way</h2>
        <p class="ac-lead">I’ve sent a sign-in link to <strong>{{ sentTo }}</strong>. It works once and expires in 20&nbsp;minutes.</p>
        <p class="ac-small">Can’t see it? Check your junk folder, or send it&nbsp;again.</p>
        <p v-if="error" class="ac-error" role="alert">{{ error }}</p>
        <div class="ac-actions ac-auth-actions">
          <button class="ac-btn ac-btn--primary" type="button" :disabled="sending" @click="send">{{ sending ? 'Sending…' : 'Send it again' }}</button>
          <button class="ac-btn ac-btn--ghost" type="button" @click="useDifferent">Use a different email</button>
        </div>
      </section>
      <div class="ac-auth-footer">
        <a href="https://onlinedisposablecamera.co.uk/">
          ← Back to website
        </a>
        <a href="https://onlinedisposablecamera.co.uk/#faq">
          Need help?
        </a>
      </div>
    </main>
  </div>
</template>
