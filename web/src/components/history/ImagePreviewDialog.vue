<script setup lang="ts">
import { Minus, Plus, RotateCcw } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import Dialog from '@/components/ui/Dialog.vue'
import { DialogTitle } from 'reka-ui'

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
    unstyled
    class="image-preview-dialog"
    @update:open="emit('update:open', $event)"
  >
    <DialogTitle class="preview-sr-title">{{ alt || '图片预览' }}</DialogTitle>
    <div class="preview-toolbar">
      <span class="preview-title">{{ alt || '图片预览' }}</span>
      <div class="preview-controls">
        <button type="button" aria-label="缩小" @click="zoom = Math.max(0.25, zoom - 0.25)">
          <Minus />
        </button>
        <span class="preview-zoom-value">{{ Math.round(zoom * 100) }}%</span>
        <button type="button" aria-label="放大" @click="zoom = Math.min(5, zoom + 0.25)">
          <Plus />
        </button>
        <button type="button" aria-label="重置缩放" @click="resetView">
          <RotateCcw />
        </button>
        <button type="button" class="preview-close" @click="emit('update:open', false)">关闭</button>
      </div>
    </div>
    <div
      class="preview-stage"
      @pointerdown="startDrag"
      @pointermove="moveDrag"
      @pointerup="endDrag"
      @pointercancel="endDrag"
    >
      <img
        v-if="src"
        :src="src"
        :alt="alt || '图片预览'"
        class="preview-image"
        draggable="false"
        :style="{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }"
      />
    </div>
  </Dialog>
</template>

<style scoped>
:global(.image-preview-dialog) {
  position: fixed;
  inset: 0;
  z-index: 1002;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  color: #fff;
  background: rgb(0 0 0 / 88%);
}

.preview-sr-title {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.preview-toolbar {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 14px 20px;
  background: linear-gradient(rgb(0 0 0 / 72%), transparent);
}

.preview-title {
  max-width: 52vw;
  overflow: hidden;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.preview-controls button {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  padding: 0;
  color: #fff;
  background: rgb(255 255 255 / 10%);
  border: 0;
  border-radius: 7px;
  cursor: pointer;
}

.preview-controls button:hover {
  background: rgb(255 255 255 / 20%);
}

.preview-controls button svg {
  width: 17px;
  height: 17px;
}

.preview-controls .preview-close {
  width: auto;
  padding: 0 12px;
  font: inherit;
  font-size: 13px;
}

.preview-zoom-value {
  min-width: 48px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.preview-stage {
  display: grid;
  width: 100%;
  height: 100%;
  padding: 72px 28px 28px;
  cursor: grab;
  touch-action: none;
  place-items: center;
  overflow: hidden;
  background-image:
    linear-gradient(45deg, rgb(255 255 255 / 3%) 25%, transparent 25%),
    linear-gradient(-45deg, rgb(255 255 255 / 3%) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgb(255 255 255 / 3%) 75%),
    linear-gradient(-45deg, transparent 75%, rgb(255 255 255 / 3%) 75%);
  background-position: 0 0, 0 10px, 10px -10px, -10px 0;
  background-size: 20px 20px;
}

.preview-stage:active {
  cursor: grabbing;
}

.preview-image {
  width: auto;
  height: auto;
  max-width: calc(100vw - 56px);
  max-height: calc(100vh - 100px);
  object-fit: contain;
  transform-origin: center;
  user-select: none;
  filter: drop-shadow(0 16px 38px rgb(0 0 0 / 45%));
}

@media (max-width: 640px) {
  .preview-title {
    display: none;
  }

  .preview-toolbar {
    justify-content: flex-end;
    padding: 10px 12px;
  }

  .preview-stage {
    padding: 62px 12px 12px;
  }
}
</style>
