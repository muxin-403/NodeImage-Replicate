<script setup lang="ts">
import { Check, Copy, ExternalLink, ImageIcon } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { linkValue, type LinkFormat } from '@/lib/links'
import type { UploadResult } from '@/lib/types'
import { copyText, formatBytes } from '@/lib/utils'

const props = defineProps<{ item: UploadResult }>()
const emit = defineEmits<{ preview: [item: UploadResult] }>()
const format = ref<LinkFormat>('direct')
const copied = ref(false)

const formats: { value: LinkFormat; label: string }[] = [
  { value: 'direct', label: '直链' },
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'bbcode', label: 'BB' },
]

const current = computed(() => linkValue(props.item, format.value))

async function copy() {
  await copyText(current.value)
  copied.value = true
  toast.success('已复制到剪贴板')
  window.setTimeout(() => { copied.value = false }, 1400)
}

function openImage() {
  window.open(props.item.url, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <article class="animate-in-up overflow-hidden rounded-2xl border bg-card shadow-sm">
    <div class="relative aspect-[4/3] overflow-hidden bg-muted/45">
      <button class="h-full w-full" type="button" aria-label="预览图片" @click="emit('preview', item)">
        <img :src="item.thumbUrl || item.url" :alt="item.filename || '上传的图片'" class="h-full w-full object-cover transition-transform duration-500 hover:scale-105" loading="lazy" />
      </button>
      <Badge variant="success" class="absolute left-3 top-3 shadow-sm">
        <Check class="mr-1 size-3" />
        上传成功
      </Badge>
    </div>
    <div class="space-y-3 p-4">
      <div class="flex items-start gap-3">
        <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <ImageIcon class="size-4" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm font-semibold">{{ item.filename || item.id }}</div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            {{ formatBytes(item.size) }}
            <span v-if="item.width && item.height"> · {{ item.width }} × {{ item.height }}</span>
          </div>
        </div>
        <Button variant="ghost" size="icon" title="打开原图" @click="openImage">
          <ExternalLink class="size-4" />
        </Button>
      </div>

      <div class="flex flex-wrap gap-1">
        <button
          v-for="entry in formats"
          :key="entry.value"
          type="button"
          class="rounded-md px-2 py-1 text-xs font-medium transition-colors"
          :class="format === entry.value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-accent hover:text-foreground'"
          @click="format = entry.value"
        >
          {{ entry.label }}
        </button>
      </div>

      <div class="flex gap-2">
        <input
          :value="current"
          readonly
          class="h-9 min-w-0 flex-1 rounded-md border bg-muted/45 px-3 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <Button size="icon" :aria-label="'复制链接'" @click="copy">
          <Check v-if="copied" class="size-4" />
          <Copy v-else class="size-4" />
        </Button>
      </div>
    </div>
  </article>
</template>
