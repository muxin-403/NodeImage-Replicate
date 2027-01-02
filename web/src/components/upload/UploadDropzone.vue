<script setup lang="ts">
import { ImagePlus, LoaderCircle, MousePointerClick, UploadCloud } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { cn, formatBytes } from '@/lib/utils'

const props = defineProps<{
  maxBytes: number
  disabled?: boolean
}>()
const emit = defineEmits<{ files: [files: File[]] }>()
const input = ref<HTMLInputElement | null>(null)
const dragging = ref(false)

const maxLabel = computed(() => formatBytes(props.maxBytes))

function choose() {
  if (!props.disabled) input.value?.click()
}

function onChange(event: Event) {
  const target = event.target as HTMLInputElement
  emit('files', Array.from(target.files || []))
  target.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (props.disabled) return
  emit('files', Array.from(event.dataTransfer?.files || []))
}
</script>

<template>
  <div
    :class="cn(
      'group relative overflow-hidden rounded-3xl border-2 border-dashed border-primary/25 bg-card/70 px-6 py-14 text-center shadow-2xl shadow-primary/5 backdrop-blur-sm transition-all sm:px-12 sm:py-20',
      !disabled && 'hover:-translate-y-0.5 hover:border-primary/55 hover:shadow-primary/10',
      dragging && 'scale-[1.01] border-primary bg-primary/5',
      disabled && 'cursor-not-allowed opacity-65',
    )"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
  >
    <div class="pointer-events-none absolute inset-0 overflow-hidden">
      <div class="absolute -right-16 -top-20 size-56 rounded-full bg-primary/8 blur-2xl" />
      <div class="absolute -bottom-24 -left-16 size-56 rounded-full bg-sky-400/8 blur-2xl" />
    </div>

    <div class="relative mx-auto flex max-w-xl flex-col items-center">
      <button
        type="button"
        class="animate-float grid size-24 place-items-center rounded-[2rem] border border-primary/15 bg-primary/10 text-primary shadow-lg shadow-primary/10 transition-transform group-hover:rotate-3"
        :disabled="disabled"
        aria-label="选择图片"
        @click="choose"
      >
        <LoaderCircle v-if="disabled" class="size-10 animate-spin" />
        <UploadCloud v-else class="size-10" />
      </button>
      <h2 class="mt-7 text-balance text-2xl font-bold tracking-tight sm:text-3xl">
        {{ disabled ? '正在处理图片…' : '拖拽图片到这里，立即上传' }}
      </h2>
      <p class="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
        支持 JPG、PNG、GIF、WebP、AVIF，单文件最大 {{ maxLabel }}。也可以直接按
        <kbd class="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">Ctrl</kbd>
        +
        <kbd class="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">V</kbd>
        粘贴剪贴板图片。
      </p>
      <button
        type="button"
        class="mt-7 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-transform hover:scale-[1.02] disabled:pointer-events-none disabled:opacity-60"
        :disabled="disabled"
        @click="choose"
      >
        <MousePointerClick class="size-4" />
        选择图片
      </button>
      <div class="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
        <ImagePlus class="size-3.5" />
        多选图片会排队，最多并行上传 2 张
      </div>
    </div>

    <input
      ref="input"
      class="hidden"
      type="file"
      multiple
      accept="image/png,image/apng,image/jpeg,image/jpg,image/gif,image/webp,image/avif"
      @change="onChange"
    />
  </div>
</template>
