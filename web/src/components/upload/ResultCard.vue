<script setup lang="ts">
import { ClipboardCopy } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { linkValue, type LinkFormat } from '@/lib/links'
import { toast } from '@/lib/notify'
import type { UploadResult } from '@/lib/types'
import { copyText, formatBytes } from '@/lib/utils'

const props = defineProps<{ item: UploadResult }>()
const emit = defineEmits<{ preview: [item: UploadResult] }>()
const format = ref<LinkFormat>('direct')
const formats: { value: LinkFormat; label: string }[] = [
  { value: 'direct', label: '直链' },
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'bbcode', label: '[BB]' },
]

const current = computed(() => linkValue(props.item, format.value))
const detail = computed(() => {
  const size = formatBytes(props.item.size)
  const dimensions = props.item.width && props.item.height
    ? `${props.item.width} × ${props.item.height}`
    : ''
  return [size, dimensions].filter(Boolean).join(' · ')
})

async function copy() {
  await copyText(current.value)
  toast.success('链接已复制')
}
</script>

<template>
  <article class="history-card upload-history-card">
    <div class="thumb-wrap" @click="emit('preview', item)">
      <img :src="item.thumbUrl || item.url" :alt="item.filename || '上传的图片'" loading="lazy" />
    </div>
    <div class="body">
      <div class="title-row">
        <div class="id">{{ item.filename || item.id }}</div>
        <div class="date">{{ detail || '上传完成' }}</div>
      </div>
      <div class="link-input">
        <input
          :value="current"
          readonly
          :aria-label="`${item.filename || item.id} 的链接`"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <button type="button" title="复制链接" aria-label="复制链接" @click="copy">
          <ClipboardCopy />
        </button>
      </div>
      <div class="format-row">
        <button
          v-for="entry in formats"
          :key="entry.value"
          type="button"
          class="format-btn-small"
          :class="{ active: format === entry.value }"
          @click="format = entry.value"
        >
          {{ entry.label }}
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.history-card .thumb-wrap {
  width: 100%;
}

.history-card .thumb-wrap img {
  width: 100%;
  height: 140px;
}

.history-card .link-input button {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
}

.history-card .link-input button svg {
  width: 16px;
  height: 16px;
}

.format-btn-small {
  font-size: 12px;
}
</style>
