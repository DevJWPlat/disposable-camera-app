<script setup>
import EventCamera from '@/components/camera/EventCamera.vue'
import { useAfterDark } from './useAfterDark.js'

const { event, copy, vars, dateLabel, fill } = useAfterDark()
</script>

<template>
  <EventCamera theme="ad" :title="event.title" :date-label="dateLabel" :vars="vars"
    :hint="fill(copy.cameraHint)" :saving-title="copy.savingTitle" :saving-copy="fill(copy.savingCopy)" />
</template>
