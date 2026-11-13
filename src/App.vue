<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { eventConfig, isAccountApp, isBuilder, eventMissing } from '@/config/event.js'
import RotateGuard from '@/components/RotateGuard.vue'

const route = useRoute()

// The turn-upright card is for the event sites, not the account pages or builder.
const showGuard = !isAccountApp && !isBuilder && !eventMissing

// Ready-made themes' cameras work sideways, so guests can take landscape shots.
const cameraWorksSideways = computed(() => Boolean(eventConfig.themeMeta) && route.name === 'camera')
</script>

<template>
  <RouterView />
  <RotateGuard v-if="showGuard" :camera-works-sideways="cameraWorksSideways" />
</template>
