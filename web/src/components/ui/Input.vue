<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  class?: HTMLAttributes['class']
  modelModifiers?: { number?: boolean }
}>()
const model = defineModel<string | number | null>()

function onInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  model.value = props.modelModifiers?.number && raw !== '' ? Number(raw) : raw
}
</script>

<template>
  <input
    v-bind="$attrs"
    :value="model ?? ''"
    :class="cn('flex h-9 w-full rounded-md border border-input bg-background/75 px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50', props.class)"
    @input="onInput"
  />
</template>
