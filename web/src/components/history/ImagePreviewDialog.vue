<script setup lang="ts">
import { Minus, Plus, RotateCcw } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'

const props = defineProps<{ open: boolean; src?: string; alt?: string }>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()
const zoom = ref(1)
const offset = ref({ x: 0, y: 0 })
const drag = ref<{ x: number; y: number; originX: number; originY: number } | null>(null)

watch(() => props.open, (open) => {
  if (open) {
    zoom.value = 1
    offset.value = { x: 0, y: 0 }
  }
})

function startDrag(event: PointerEvent) {
  if (event.button !== 0) return
  drag.value = {
    x: event.clientX,
    y: event.clientY,
    originX: offset.value.x,
    originY: offset.value.y,
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveDrag(event: PointerEvent) {
  if (!drag.value) return
  offset.value = {
    x: drag.value.originX + event.clientX - drag.value.x,
    y: drag.value.originY + event.clientY - drag.value.y,
  }
}

function endDrag(event: PointerEvent) {
  if (!drag.value) return
  drag.value = null
  ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
}

function resetView() {
  zoom.value = 1
  offset.value = { x: 0, y: 0 }
}
</script>

<template>
  <Dialog
    :open="open"
    :title="alt || '图片预览'"
    class="max-w-[min(96vw,1100px)] overflow-hidden p-0"
    hide-close
    @update:open="emit('update:open', $event)"
  >
    <div class="flex items-center justify-between border-b bg-card/95 px-4 py-3">
      <span class="max-w-[60%] truncate text-sm font-medium">{{ alt || '图片预览' }}</span>
      <div class="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="缩小" @click="zoom = Math.max(0.25, zoom - 0.25)">
          <Minus class="size-4" />
        </Button>
        <span class="w-14 text-center text-xs text-muted-foreground">{{ Math.round(zoom * 100) }}%</span>
        <Button variant="ghost" size="icon" aria-label="放大" @click="zoom = Math.min(5, zoom + 0.25)">
          <Plus class="size-4" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="重置缩放" @click="resetView">
          <RotateCcw class="size-4" />
        </Button>
        <Button variant="ghost" size="sm" @click="emit('update:open', false)">关闭</Button>
      </div>
    </div>
    <div
      class="grid h-[min(75vh,760px)] cursor-grab touch-none place-items-center overflow-hidden bg-[repeating-conic-gradient(#0001_0%_25%,transparent_0%_50%)] bg-[length:20px_20px] p-4 active:cursor-grabbing"
      @pointerdown="startDrag"
      @pointermove="moveDrag"
      @pointerup="endDrag"
      @pointercancel="endDrag"
    >
      <img
        v-if="src"
        :src="src"
        :alt="alt || '图片预览'"
        class="max-h-full max-w-full origin-center select-none object-contain shadow-2xl"
        draggable="false"
        :style="{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }"
      />
    </div>
  </Dialog>
</template>
