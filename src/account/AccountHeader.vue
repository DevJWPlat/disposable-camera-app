<script setup>
import { ref, watch } from 'vue'
import { apiRequest } from '@/composables/api.js'
import { useRouter, useRoute } from 'vue-router'
import logo from './logo-long.png'
import { account, signOut } from './useAccount.js'

const router = useRouter()
const route = useRoute()
const founderAdmin = ref(false)
const managementAccess = ref(false)

watch(
  () => [account.value?.email, route.fullPath],
  async ([email], previous, onCleanup) => {
    let cancelled = false
    onCleanup(() => { cancelled = true })
    founderAdmin.value = false
    managementAccess.value = false
    if (!email) return

    try {
      const result = await apiRequest('/api/account/founder/access')
      if (!cancelled) { founderAdmin.value = result.founderAdmin === true; managementAccess.value = result.canAccess === true || result.invitationPending === true }
    } catch {
      if (!cancelled) { founderAdmin.value = false; managementAccess.value = false }
    }
  },
  { immediate: true }
)

const logoutDialog = ref(null)
const leaving = ref(false)
const logoutError = ref('')

function askToLeave() {
  logoutError.value = ''
  logoutDialog.value?.showModal()
}

function cancelLogout() {
  if (!leaving.value) logoutDialog.value?.close()
}

async function leave() {
  if (leaving.value) return
  leaving.value = true
  logoutError.value = ''
  try {
    await signOut()
    logoutDialog.value?.close()
    await router.replace({ name: 'account-sign-in' })
  } catch {
    logoutError.value = 'Could not sign out. Please try again.'
  } finally {
    leaving.value = false
  }
}
</script>

<template>
  <header class="ac-header">
    <div class="ac-wrap ac-header__row">
      <a class="ac-header__brand" href="https://onlinedisposablecamera.co.uk/" aria-label="Online Disposable Camera home">
        <img :src="logo" alt="Online Disposable Camera" />
      </a>
      <nav v-if="account" class="ac-header__nav" aria-label="Account navigation">
        <RouterLink to="/" :class="{ 'is-active': route.name !== 'account-new' && !route.meta.founder }">My events</RouterLink>
        <RouterLink to="/events/new" :class="{ 'is-active': route.name === 'account-new' }">Create event</RouterLink>
        <RouterLink
          v-if="managementAccess"
          to="/founder"
          :class="{ 'is-active': route.meta.founder === true }"
        >{{ founderAdmin ? 'Founder dashboard' : 'Team dashboard' }}</RouterLink>
      </nav>
      <div v-if="account" class="ac-header__who">
        <span class="ac-header__email">{{ account.email }}</span>
        <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="askToLeave">Sign out</button>
      </div>
    </div>
    <dialog
      ref="logoutDialog"
      class="ac-logout-dialog"
      aria-labelledby="ac-logout-title"
      @cancel.prevent="cancelLogout"
    >
      <button
        class="ac-logout-close"
        type="button"
        aria-label="Close confirmation"
        :disabled="leaving"
        @click="cancelLogout"
      >×</button>

      <div class="ac-auth-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="1.7" stroke-linecap="round"
          stroke-linejoin="round">
          <path d="M10 17l5-5-5-5M15 12H3"/>
          <path d="M13 3h6a2 2 0 012 2v14a2 2 0 01-2 2h-6"/>
        </svg>
      </div>

      <h2 id="ac-logout-title" class="ac-h2">
        Are you sure you want to sign out?
      </h2>
      <p class="ac-small">
        Your saved events will be here when you return.
        You can sign back in at any time.
      </p>

      <p v-if="logoutError" class="ac-error" role="alert">
        {{ logoutError }}
      </p>

      <div class="ac-logout-actions">
        <button class="ac-btn ac-btn--ghost" type="button"
          autofocus :disabled="leaving" @click="cancelLogout">
          Cancel
        </button>
        <button class="ac-btn ac-btn--primary" type="button"
          :disabled="leaving" @click="leave">
          {{ leaving ? 'Signing out…' : 'Sign out' }}
        </button>
      </div>
    </dialog>
  </header>
</template>
