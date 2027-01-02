<script setup lang="ts">
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{ value?: number; class?: string }>(), { value: 0 })
</script>

<template>
  <div :class="cn('relative h-2 w-full overflow-hidden rounded-full bg-secondary', props.class)">
    <div class="h-full bg-primary transition-all" :style="{ width: `${Math.min(100, Math.max(0, value))}%` }" />
  </div>
</template>
