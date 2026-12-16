<script setup>
import EventCamera from '@/components/camera/EventCamera.vue'
import { useSoftFilm } from './useSoftFilm.js'

const { event, copy, vars, dateLabel, fill } = useSoftFilm()
</script>

<template>
  <EventCamera theme="sf" :title="event.title" :date-label="dateLabel" :vars="vars"
    :hint="fill(copy.cameraIntro)" :saving-title="copy.savingTitle" :saving-copy="fill(copy.savingCopy)" />
</template>
