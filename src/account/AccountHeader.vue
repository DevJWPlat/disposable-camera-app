<script setup>
import { useRouter } from 'vue-router'
import logo from './logo-long.png'
import { account, signOut } from './useAccount.js'

const router = useRouter()

async function leave() {
  await signOut()
  router.replace({ name: 'account-sign-in' })
}
</script>

<template>
  <header class="ac-header">
    <div class="ac-wrap ac-header__row">
      <a class="ac-header__brand" href="https://onlinedisposablecamera.co.uk/" aria-label="Online Disposable Camera home">
        <img :src="logo" alt="Online Disposable Camera" />
      </a>
      <div v-if="account" class="ac-header__who">
        <span class="ac-header__email">{{ account.email }}</span>
        <button class="ac-btn ac-btn--ghost ac-btn--small" type="button" @click="leave">Sign out</button>
      </div>
    </div>
  </header>
</template>
