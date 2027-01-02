<script setup lang="ts">
import {
  CheckSquare2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Database,
  ImageOff,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import ImagePreviewDialog from '@/components/history/ImagePreviewDialog.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import { api } from '@/lib/api'
import { linkValue, type LinkFormat } from '@/lib/links'
import type { ImageItem } from '@/lib/types'
import { copyText, formatBytes, formatDate } from '@/lib/utils'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const items = ref<ImageItem[]>([])
const loading = ref(false)
const page = ref(1)
const total = ref(0)
const totalPages = ref(1)
const selected = ref(new Set<string>())
const copying = ref(false)
const format = ref<LinkFormat>('direct')
const previewOpen = ref(false)
const previewItem = ref<ImageItem | null>(null)

const allSelected = computed(() => items.value.length > 0 && selected.value.size === items.value.length)
const someSelected = computed(() => selected.value.size > 0 && !allSelected.value)
const formattedSelectionLabel = computed(() => selected.value.size ? `已选择 ${selected.value.size} 张` : '全选本页')

const pageNumbers = computed(() => {
  const result: (number | 'ellipsis')[] = []
  for (let i = 1; i <= totalPages.value; i += 1) {
    if (i === 1 || i === totalPages.value || Math.abs(i - page.value) <= 2) result.push(i)
    else if (result.at(-1) !== 'ellipsis') result.push('ellipsis')
  }
  return result
})

async function load(targetPage = page.value) {
  loading.value = true
  try {
    const response = await api.images(targetPage, 12)
    if (targetPage > response.totalPages && response.totalPages > 0) {
      return await load(response.totalPages)
    }
    items.value = response.items
    total.value = response.total
    totalPages.value = Math.max(1, response.totalPages)
    page.value = response.currentPage || targetPage
    selected.value = new Set()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '获取历史记录失败')
  } finally {
    loading.value = false
  }
}

function toggle(id: string, checked: boolean) {
  const next = new Set(selected.value)
  if (checked) next.add(id)
  else next.delete(id)
  selected.value = next
}

function toggleAll(checked: boolean) {
  selected.value = checked ? new Set(items.value.map((item) => item.id)) : new Set()
}

function openPreview(item: ImageItem) {
  previewItem.value = item
  previewOpen.value = true
}

async function copySelected() {
  const chosen = items.value.filter((item) => selected.value.has(item.id))
  if (!chosen.length) {
    toast.info('请先选择图片')
    return
  }
  copying.value = true
  try {
    await copyText(chosen.map((item) => linkValue(item, format.value)).join('\n'))
    toast.success(`已复制 ${chosen.length} 条链接`)
  } finally {
    copying.value = false
  }
}

async function remove(ids: string[]) {
  if (!ids.length) return
  const label = ids.length === 1 ? '这张图片' : `选中的 ${ids.length} 张图片`
  if (!await ui.confirm({
    title: '删除图片',
    description: `确定删除${label}吗？此操作不可恢复。`,
    confirmText: '删除',
    destructive: true,
  })) return
  try {
    await api.deleteImages(ids)
    toast.success('删除完成')
    await load(page.value)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '删除失败')
  }
}

onMounted(() => load(1))
</script>

<template>
  <div class="page-shell">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight">上传历史</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          共 {{ total }} 张图片，每页显示 12 张。
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="loading" @click="load(page)">
        <RefreshCw :class="['size-4', loading && 'animate-spin']" />
        刷新
      </Button>
    </div>

    <div class="glass-panel mt-6 rounded-xl p-3">
      <div class="flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-sm">
          <Checkbox
            :model-value="allSelected ? true : someSelected ? 'indeterminate' : false"
            @update:model-value="toggleAll($event === true)"
          />
          <span>{{ formattedSelectionLabel }}</span>
        </label>
        <div class="ml-auto flex flex-wrap items-center gap-2">
          <select v-model="format" class="h-8 rounded-md border bg-background px-2 text-xs font-medium outline-none focus:ring-2 focus:ring-ring">
            <option value="direct">直链</option>
            <option value="html">HTML</option>
            <option value="markdown">Markdown</option>
            <option value="bbcode">BB</option>
          </select>
          <Button variant="outline" size="sm" :disabled="!selected.size || copying" @click="copySelected">
            <ClipboardCopy class="size-3.5" />
            复制所选
          </Button>
          <Button variant="destructive" size="sm" :disabled="!selected.size" @click="remove([...selected])">
            <Trash2 class="size-3.5" />
            删除所选
          </Button>
        </div>
      </div>
    </div>

    <div v-if="loading" class="grid min-h-72 place-items-center">
      <div class="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle class="size-5 animate-spin" />
        正在加载图片…
      </div>
    </div>

    <div v-else-if="!items.length" class="mt-8 grid min-h-80 place-items-center rounded-2xl border border-dashed bg-card/45 p-10 text-center">
      <div>
        <ImageOff class="mx-auto size-12 text-muted-foreground/60" />
        <h2 class="mt-4 text-lg font-semibold">还没有上传图片</h2>
        <p class="mt-1 text-sm text-muted-foreground">返回上传页选择第一张图片吧。</p>
        <RouterLink to="/" class="mt-5 inline-flex">
          <Button>去上传</Button>
        </RouterLink>
      </div>
    </div>

    <div v-else class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <article
        v-for="item in items"
        :key="item.id"
        class="animate-in-up group overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-lg"
        :class="selected.has(item.id) && 'ring-2 ring-primary ring-offset-2 ring-offset-background'"
      >
        <div class="relative aspect-[4/3] overflow-hidden bg-muted/40">
          <button class="h-full w-full" type="button" :aria-label="`预览 ${item.id}`" @click="openPreview(item)">
            <img :src="item.thumbUrl || item.url" :alt="item.id" loading="lazy" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
          </button>
          <div class="absolute left-3 top-3 rounded-lg border bg-background/85 p-1.5 shadow-sm backdrop-blur">
            <Checkbox
              :model-value="selected.has(item.id)"
              @update:model-value="toggle(item.id, $event === true)"
            />
          </div>
          <Badge v-if="item.storage === 'webdav'" variant="secondary" class="absolute right-3 top-3 backdrop-blur">
            <Database class="mr-1 size-3" />
            WebDAV
          </Badge>
          <Button
            variant="destructive"
            size="icon"
            class="absolute bottom-3 right-3 size-8 opacity-0 shadow-lg transition-opacity group-hover:opacity-100 focus:opacity-100"
            aria-label="删除图片"
            @click="remove([item.id])"
          >
            <Trash2 class="size-4" />
          </Button>
        </div>
        <div class="space-y-3 p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="truncate text-sm font-semibold">{{ item.id }}</div>
              <div class="mt-0.5 text-xs text-muted-foreground">
                {{ formatDate(item.createdAt) }}
                <span v-if="item.size"> · {{ formatBytes(item.size) }}</span>
              </div>
            </div>
          </div>
          <div class="flex gap-1.5">
            <input
              :value="linkValue(item, format)"
              readonly
              class="h-8 min-w-0 flex-1 rounded-md border bg-muted/40 px-2 text-xs outline-none focus:ring-2 focus:ring-ring"
              @focus="($event.target as HTMLInputElement).select()"
            />
            <Button variant="secondary" size="icon" class="size-8" aria-label="复制链接" @click="copyText(linkValue(item, format)).then(() => toast.success('已复制'))">
              <ClipboardCopy class="size-3.5" />
            </Button>
          </div>
        </div>
      </article>
    </div>

    <div v-if="items.length && totalPages > 1" class="mt-8 flex flex-wrap items-center justify-center gap-1.5">
      <Button variant="outline" size="icon" :disabled="page <= 1 || loading" aria-label="上一页" @click="load(page - 1)">
        <ChevronLeft class="size-4" />
      </Button>
      <template v-for="(entry, index) in pageNumbers" :key="`${entry}-${index}`">
        <span v-if="entry === 'ellipsis'" class="px-2 text-muted-foreground">…</span>
        <Button
          v-else
          :variant="entry === page ? 'default' : 'outline'"
          size="icon"
          class="size-9"
          :aria-label="`第 ${entry} 页`"
          @click="load(entry)"
        >
          {{ entry }}
        </Button>
      </template>
      <Button variant="outline" size="icon" :disabled="page >= totalPages || loading" aria-label="下一页" @click="load(page + 1)">
        <ChevronRight class="size-4" />
      </Button>
    </div>

    <ImagePreviewDialog
      v-model:open="previewOpen"
      :src="previewItem?.url"
      :alt="previewItem?.id || '图片预览'"
    />
  </div>
</template>
