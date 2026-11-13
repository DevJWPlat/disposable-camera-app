<script setup>
// "Turn your phone upright", shown when a phone is held sideways. It matches
// the event's design. Ready-made themes skip it on the camera, which works
// sideways too (photos then come out landscape).
import { computed } from 'vue'
import { eventConfig } from '@/config/event.js'

const props = defineProps({
  // True when this screen also works sideways (the ready-made cameras).
  cameraWorksSideways: { type: Boolean, default: false },
})

const colours = eventConfig.settings?.colours || {}

const LOOKS = {
  'soft-film': {
    '--rg-bg': colours.paper || '#f1e8da',
    '--rg-ink': colours.ink || '#2b2420',
    '--rg-muted': colours.muted || '#7a6a5c',
    '--rg-accent': colours.accent || '#b8562e',
    '--rg-title-font': "'Lora', Georgia, serif",
    '--rg-title-style': 'italic',
    '--rg-title-weight': '500',
    '--rg-title-case': 'none',
    '--rg-title-spacing': '0',
    '--rg-body-font': "'Inter', system-ui, sans-serif",
  },
  'after-dark': {
    '--rg-bg': '#050505',
    '--rg-ink': '#ffffff',
    '--rg-muted': 'rgba(255, 255, 255, 0.72)',
    '--rg-accent': colours.glow || '#c9b2ff',
    '--rg-title-font': "'Inter Display', 'Inter', system-ui, sans-serif",
    '--rg-title-style': 'normal',
    '--rg-title-weight': '900',
    '--rg-title-case': 'uppercase',
    '--rg-title-spacing': '-0.02em',
    '--rg-body-font': "'Inter', system-ui, sans-serif",
  },
  'classic-editorial': {
    '--rg-bg': colours.paper || '#f7f5ef',
    '--rg-ink': colours.ink || '#111111',
    '--rg-muted': colours.muted || '#6d6a65',
    '--rg-accent': colours.ink || '#111111',
    '--rg-title-font': "Georgia, 'Times New Roman', serif",
    '--rg-title-style': 'normal',
    '--rg-title-weight': '400',
    '--rg-title-case': 'uppercase',
    '--rg-title-spacing': '0.12em',
    '--rg-body-font': "Montserrat, Arial, sans-serif",
  },
  'sophies-last-rodeo': {
    '--rg-bg': '#151111',
    '--rg-ink': '#f6e9dc',
    '--rg-muted': '#9b7f78',
    '--rg-accent': '#de7e93',
    '--rg-title-font': "Georgia, 'Times New Roman', serif",
    '--rg-title-style': 'normal',
    '--rg-title-weight': '700',
    '--rg-title-case': 'none',
    '--rg-title-spacing': '0',
    '--rg-body-font': "'Montserrat', system-ui, sans-serif",
  },
  // Caz & Dan's original blush card.
  'caz-and-dan': {
    '--rg-bg': 'linear-gradient(180deg, #fff5f2 0%, #fdc6b6 100%)',
    '--rg-ink': '#2a1e1c',
    '--rg-muted': '#76564d',
    '--rg-accent': '#d94f73',
    '--rg-title-font': "Georgia, 'Times New Roman', serif",
    '--rg-title-style': 'normal',
    '--rg-title-weight': '400',
    '--rg-title-case': 'none',
    '--rg-title-spacing': '0',
    '--rg-body-font': "'Montserrat', system-ui, sans-serif",
  },
}

const NEUTRAL = {
  '--rg-bg': '#f7f5ef',
  '--rg-ink': '#101010',
  '--rg-muted': '#68645f',
  '--rg-accent': '#7437ff',
  '--rg-title-font': "system-ui, -apple-system, sans-serif",
  '--rg-title-style': 'normal',
  '--rg-title-weight': '700',
  '--rg-title-case': 'none',
  '--rg-title-spacing': '-0.01em',
  '--rg-body-font': "system-ui, -apple-system, sans-serif",
}

const look = computed(() => LOOKS[eventConfig.key] || NEUTRAL)
const readyMade = Boolean(eventConfig.themeMeta)
</script>

<template>
  <div v-if="!props.cameraWorksSideways" class="rotate-guard" :style="look" role="status" aria-live="polite">
    <div class="rotate-guard__card">
      <svg class="rotate-guard__icon" viewBox="0 0 48 48" aria-hidden="true">
        <rect x="15" y="6" width="18" height="30" rx="4" />
        <path d="M8 30a16 16 0 0 0 26 9" />
        <path d="M30 35.5 34 39l-4.5 2.5" />
      </svg>
      <strong class="rotate-guard__title">Turn your phone upright</strong>
      <p class="rotate-guard__text">
        <template v-if="readyMade">This page works best upright. In the camera, you can take photos either&nbsp;way.</template>
        <template v-else>This camera works best in&nbsp;portrait.</template>
      </p>
    </div>
  </div>
</template>

<style>
.rotate-guard {
  display: none;
}

/* Phones held sideways (short and touch screen). */
@media (orientation: landscape) and (max-height: 600px) and (pointer: coarse) {
  .rotate-guard {
    position: fixed;
    z-index: 99999;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 24px max(24px, env(safe-area-inset-right)) 24px max(24px, env(safe-area-inset-left));
    background: var(--rg-bg);
    color: var(--rg-ink);
    font-family: var(--rg-body-font);
    text-align: center;
    -webkit-font-smoothing: antialiased;
  }
}

.rotate-guard__card {
  display: grid;
  width: min(100%, 380px);
  justify-items: center;
}

.rotate-guard__icon {
  width: 46px;
  height: 46px;
  margin-bottom: 14px;
  fill: none;
  stroke: var(--rg-accent);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.rotate-guard__title {
  display: block;
  font-family: var(--rg-title-font);
  font-size: 28px;
  font-style: var(--rg-title-style);
  font-weight: var(--rg-title-weight);
  line-height: 1.1;
  letter-spacing: var(--rg-title-spacing);
  text-transform: var(--rg-title-case);
  text-wrap: balance;
}

.rotate-guard__text {
  margin: 12px 0 0;
  color: var(--rg-muted);
  font-size: 14px;
  line-height: 1.5;
  text-wrap: pretty;
}
</style>
