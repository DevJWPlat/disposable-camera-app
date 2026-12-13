<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
const props = defineProps({
  modelValue: { type: [String, Number], required: true },
  options: { type: Array, required: true },
  label: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])
const root = ref(null)
const trigger = ref(null)
const menu = ref(null)
const open = ref(false)
const selected = computed(() => props.options.find(o => o.value === props.modelValue))
const buttons = () => Array.from(menu.value?.querySelectorAll('button:not(:disabled)') || [])
function close(restore = false) {
  open.value = false
  if (restore) trigger.value?.focus()
}
async function show(last = false) {
  if (props.disabled) return
  open.value = true
  await nextTick()
  const items = buttons()
  const current = items.find(b => b.getAttribute('aria-pressed') === 'true')
  ;(last ? items.at(-1) : current || items[0])?.focus()
}
function choose(value) {
  if (props.disabled) return
  close(true)
  if (value !== props.modelValue) emit('update:modelValue', value)
}
function keys(e) {
  if (e.key === 'Escape' && open.value) { e.preventDefault(); e.stopPropagation(); close(true); return }
  if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
  if (!open.value) {
    if (e.key === 'Home' || e.key === 'End') return
    e.preventDefault(); show(e.key === 'ArrowUp'); return
  }
  e.preventDefault()
  const items = buttons()
  if (!items.length) return
  const i = items.indexOf(document.activeElement)
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[j]?.focus()
}
function outside(e) { if (!root.value?.contains(e.target)) close() }
function focusout(e) { if (e.relatedTarget && !root.value?.contains(e.relatedTarget)) close() }
watch(() => props.disabled, v => { if (v) close() })
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="odc-field" @keydown="keys" @focusout="focusout">
    <span class="odc-field__label">{{ label }}</span>
    <div class="odc-listbox">
      <button ref="trigger" type="button" class="odc-listbox__trigger" :class="{'is-open': open}" :aria-label="label + ': ' + (selected?.label || 'Select an option')" :aria-expanded="open" :aria-disabled="disabled" @click="open ? close(true) : show()">
        <span>{{ selected?.label || 'Select an option' }}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div v-if="open" ref="menu" class="odc-listbox__menu" role="group" :aria-label="label + ' options'">
        <button v-for="option in options" :key="option.value" type="button" class="odc-listbox__option" :aria-pressed="option.value === modelValue" @click="choose(option.value)">
          <span>{{ option.label }}</span>
          <svg v-if="option.value === modelValue" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 4 4L19 6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
    </div>
  </div>
</template>
