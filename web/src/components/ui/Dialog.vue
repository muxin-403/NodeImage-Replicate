<script setup lang="ts">
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  open?: boolean
  title?: string
  description?: string
  class?: string
  hideClose?: boolean
  unstyled?: boolean
}>(), { open: false })
const emit = defineEmits<{ 'update:open': [value: boolean] }>()
const contentClass = computed(() => props.unstyled
  ? props.class
  : cn(
      'fixed left-1/2 top-1/2 z-[1001] grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-card p-6 shadow-2xl focus:outline-none',
      props.class,
    ))
</script>

<template>
  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[1001] bg-black/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out" />
      <DialogContent
        :class="contentClass"
      >
        <template v-if="unstyled">
          <slot />
        </template>
        <template v-else>
          <div class="space-y-1.5 pr-8">
            <DialogTitle v-if="title" class="text-lg font-semibold tracking-tight">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="text-sm text-muted-foreground">{{ description }}</DialogDescription>
            <slot name="header" />
          </div>
          <slot />
          <DialogClose
            v-if="!hideClose"
            class="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <X class="size-4" />
            <span class="sr-only">关闭</span>
          </DialogClose>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
