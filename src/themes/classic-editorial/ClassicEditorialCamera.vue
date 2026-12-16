<script setup>
import EventCamera from '@/components/camera/EventCamera.vue'
import { useClassicEditorial } from './useClassicEditorial.js'

const { event, copy, vars, dateLabel, fill } = useClassicEditorial()
</script>

<template>
  <EventCamera theme="ce" :title="event.title" :date-label="dateLabel" :vars="vars"
    :hint="fill(copy.cameraIntro)" :saving-title="copy.savingTitle" :saving-copy="fill(copy.savingCopy)" />
</template>
