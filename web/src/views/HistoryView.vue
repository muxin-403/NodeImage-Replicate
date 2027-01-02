<script setup lang="ts">
import {
  ClipboardCopy,
  History,
  ImageOff,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import ImagePreviewDialog from '@/components/history/ImagePreviewDialog.vue'
import { api } from '@/lib/api'
import { linkValue, type LinkFormat } from '@/lib/links'
import { toast } from '@/lib/notify'
import type { ImageItem } from '@/lib/types'
import { copyText, formatBytes, formatDate } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const PAGE_SIZE = 20
const formatOptions: { value: LinkFormat; label: string }[] = [
  { value: 'direct', label: '直链' },
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'bbcode', label: '[BB]' },
]

const ui = useUiStore()
const auth = useAuthStore()
const items = ref<ImageItem[]>([])
const loading = ref(false)
const page = ref(1)
const total = ref(0)
const totalPages = ref(1)
const selected = ref(new Set<string>())
const copying = ref(false)
const itemFormats = ref(new Map<string, LinkFormat>())
const batchCopyOpen = ref(false)
const previewOpen = ref(false)
const previewItem = ref<ImageItem | null>(null)

const allSelected = computed(() => items.value.length > 0 && selected.value.size === items.value.length)
const someSelected = computed(() => selected.value.size > 0 && !allSelected.value)
const selectionLabel = computed(() => selected.value.size
  ? `已选择 ${selected.value.size} 张`
  : '全选')

const pageNumbers = computed(() => {
  const entries: (number | 'ellipsis')[] = []
  for (let current = 1; current <= totalPages.value; current += 1) {
    if (
      current === 1
      || current === totalPages.value
      || Math.abs(current - page.value) <= 2
    ) {
      entries.push(current)
    } else if (
      (current === 2 || current === totalPages.value - 1)
      && entries.at(-1) !== 'ellipsis'
    ) {
      entries.push('ellipsis')
    }
  }
  return entries
})

function formatOf(item: ImageItem) {
  return itemFormats.value.get(item.id) || 'direct'
}

async function load(targetPage = page.value) {
  if (loading.value) return
  loading.value = true
  batchCopyOpen.value = false
  try {
    let safePage = Math.max(1, targetPage)
    let response = await api.images(safePage, PAGE_SIZE)
    if (safePage > response.totalPages && response.totalPages > 0) {
      safePage = response.totalPages
      response = await api.images(safePage, PAGE_SIZE)
    }
    items.value = response.items
    total.value = response.total
    totalPages.value = Math.max(1, response.totalPages)
    page.value = response.currentPage || safePage
    selected.value = new Set()
    itemFormats.value = new Map()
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
  if (!next.size) batchCopyOpen.value = false
}

function toggleAll(checked: boolean) {
  selected.value = checked ? new Set(items.value.map(item => item.id)) : new Set()
  if (!checked) batchCopyOpen.value = false
}

function openPreview(item: ImageItem) {
  previewItem.value = item
  previewOpen.value = true
}

async function copyValue(value: string, count = 1) {
  await copyText(value)
  toast.success(count > 1 ? `已复制 ${count} 条链接` : '链接已复制')
}

async function copyOne(item: ImageItem) {
  try {
    await copyValue(linkValue(item, formatOf(item)))
  } catch {
    toast.error('复制失败，请手动选择链接')
  }
}

async function selectFormat(item: ImageItem, format: LinkFormat) {
  itemFormats.value.set(item.id, format)
  itemFormats.value = new Map(itemFormats.value)
  try {
    await copyValue(linkValue(item, format))
  } catch {
    toast.error('复制失败，请手动选择链接')
  }
}

async function copySelected(format: LinkFormat) {
  const chosen = items.value.filter(item => selected.value.has(item.id))
  if (!chosen.length) {
    toast.info('请先选择图片')
    return
  }
  copying.value = true
  batchCopyOpen.value = false
  try {
    await copyValue(chosen.map(item => linkValue(item, format)).join('\n'), chosen.length)
  } catch {
    toast.error('复制失败，请手动选择链接')
  } finally {
    copying.value = false
  }
}

async function remove(ids: string[]) {
  if (!ids.length) return
  const label = ids.length === 1 ? '这张图片' : `选中的 ${ids.length} 张图片`
  const confirmed = await ui.confirm({
    title: '删除图片',
    description: `确定删除${label}吗？此操作不可恢复。`,
    confirmText: '删除',
    destructive: true,
  })
  if (!confirmed) return
  try {
    await api.deleteImages(ids)
    toast.success('删除完成')
    await load(page.value)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '删除失败')
  }
}

function imageDetail(item: ImageItem) {
  const date = formatDate(item.createdAt)
  const size = formatBytes(item.size)
  return [date, size].filter(Boolean).join(' · ')
}

onMounted(() => load(1))
watch(() => auth.user?.id, (userId) => {
  if (userId) void load(page.value)
})
</script>

<template>
  <section class="history-view" aria-labelledby="history-title">
    <div class="recent-images">
      <div class="history-header">
        <h3 id="history-title">
          <History aria-hidden="true" />
          历史上传
        </h3>
        <div class="history-header-actions">
          <span class="history-count">共 {{ total }} 张</span>
          <button
            class="tailwind-btn"
            type="button"
            :disabled="loading"
            :aria-busy="loading"
            @click="load(page)"
          >
            <RefreshCw class="history-action-icon" :class="{ spinning: loading }" aria-hidden="true" />
            刷新
          </button>
        </div>
      </div>

      <div v-if="items.length" class="batch-actions-bar">
        <div class="batch-actions-content">
          <div class="batch-selection">
            <label class="batch-checkbox">
              <input
                type="checkbox"
                :checked="allSelected"
                :indeterminate="someSelected"
                aria-label="全选本页图片"
                @change="toggleAll(($event.target as HTMLInputElement).checked)"
              />
              <span class="checkmark" aria-hidden="true"></span>
            </label>
            <span class="selection-text">{{ selectionLabel }}</span>
          </div>

          <div
            class="batch-operations"
            :class="{ visible: selected.size > 0 }"
            :inert="selected.size === 0"
            :aria-hidden="selected.size === 0"
          >
            <button
              class="tailwind-btn batch-btn"
              type="button"
              aria-haspopup="menu"
              :aria-expanded="batchCopyOpen"
              :disabled="copying"
              @click="batchCopyOpen = !batchCopyOpen"
            >
              <ClipboardCopy class="history-action-icon" aria-hidden="true" />
              复制链接
            </button>
            <div v-if="batchCopyOpen && selected.size" class="copy-dropdown batch-copy-menu" role="menu">
              <button
                v-for="entry in formatOptions"
                :key="entry.value"
                class="tailwind-btn batch-btn copy-option"
                type="button"
                role="menuitem"
                @click="copySelected(entry.value)"
              >
                {{ entry.label }}
              </button>
            </div>
            <button
              class="tailwind-btn batch-btn danger"
              type="button"
              @click="remove([...selected])"
            >
              <Trash2 class="history-action-icon" aria-hidden="true" />
              删除
            </button>
          </div>
        </div>
      </div>

      <div v-if="loading" class="history-state" aria-live="polite">
        <LoaderCircle class="state-icon spinning" aria-hidden="true" />
        <p>正在加载图片…</p>
      </div>

      <div v-else-if="!items.length" class="history-state">
        <ImageOff class="state-icon" aria-hidden="true" />
        <h4>还没有上传图片</h4>
        <p>返回上传页选择第一张图片吧。</p>
        <RouterLink class="tailwind-btn" to="/">去上传</RouterLink>
      </div>

      <div v-else class="images-grid">
        <article
          v-for="item in items"
          :key="item.id"
          class="history-card"
          :class="{ selected: selected.has(item.id) }"
        >
          <div class="checkbox-abs">
            <input
              :id="`checkbox-${item.id}`"
              type="checkbox"
              :checked="selected.has(item.id)"
              :aria-label="`选择 ${item.id}`"
              @change="toggle(item.id, ($event.target as HTMLInputElement).checked)"
            />
            <label :for="`checkbox-${item.id}`" aria-hidden="true"></label>
          </div>

          <div class="thumb-wrap">
            <button
              class="thumb-preview-button"
              type="button"
              :aria-label="`预览 ${item.id}`"
              @click="openPreview(item)"
            >
              <img :src="item.thumbUrl || item.url" :alt="item.filename || item.id" loading="lazy" />
            </button>
            <span v-if="item.storage === 'webdav'" class="storage-badge">WebDAV</span>
            <button
              class="delete-btn"
              type="button"
              title="删除"
              :aria-label="`删除 ${item.id}`"
              @click.stop="remove([item.id])"
            >
              <Trash2 aria-hidden="true" />
            </button>
          </div>

          <div class="body">
            <div class="title-row">
              <div class="id" :title="item.id">{{ item.id }}</div>
              <div class="date">{{ imageDetail(item) }}</div>
            </div>

            <div class="link-input">
              <input
                :value="linkValue(item, formatOf(item))"
                readonly
                :aria-label="`${item.id} 的链接`"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <button type="button" title="复制链接" aria-label="复制链接" @click="copyOne(item)">
                <ClipboardCopy aria-hidden="true" />
              </button>
            </div>

            <div class="format-row">
              <button
                v-for="entry in formatOptions"
                :key="entry.value"
                class="format-btn-small"
                :class="{ active: formatOf(item) === entry.value }"
                type="button"
                :aria-pressed="formatOf(item) === entry.value"
                @click="selectFormat(item, entry.value)"
              >
                {{ entry.label }}
              </button>
            </div>
          </div>
        </article>
      </div>

      <div v-if="items.length && totalPages > 1" class="pagination-container">
        <div class="pagination-controls">
          <button
            class="pagination-btn"
            :class="{ disabled: page <= 1 || loading }"
            type="button"
            :disabled="page <= 1 || loading"
            @click="load(page - 1)"
          >
            上一页
          </button>
          <template v-for="(entry, index) in pageNumbers" :key="`${entry}-${index}`">
            <span v-if="entry === 'ellipsis'" class="pagination-ellipsis">...</span>
            <button
              v-else
              class="pagination-btn"
              :class="{ active: entry === page }"
              type="button"
              :aria-current="entry === page ? 'page' : undefined"
              :disabled="loading"
              @click="load(entry)"
            >
              {{ entry }}
            </button>
          </template>
          <button
            class="pagination-btn"
            :class="{ disabled: page >= totalPages || loading }"
            type="button"
            :disabled="page >= totalPages || loading"
            @click="load(page + 1)"
          >
            下一页
          </button>
        </div>
        <div class="pagination-info">
          第 {{ page }} / {{ totalPages }} 页，共 {{ total }} 张图片
        </div>
      </div>
    </div>

    <ImagePreviewDialog
      v-model:open="previewOpen"
      :src="previewItem?.url"
      :alt="previewItem?.filename || previewItem?.id || '图片预览'"
    />
  </section>
</template>

<style scoped>
.history-view {
  width: 100%;
}

.history-header {
  margin-bottom: 8px;
}

.history-header h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-primary);
  font-size: 1.25rem;
}

.history-header h3 svg {
  width: 20px;
  height: 20px;
  color: var(--color-primary);
}

.history-header-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.history-count {
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  white-space: nowrap;
}

.history-action-icon {
  width: 15px;
  height: 15px;
}

.spinning {
  animation: history-spin 0.8s linear infinite;
}

.batch-actions-bar {
  width: 100%;
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  background: var(--color-background-light);
}

.batch-actions-content {
  min-height: 42px;
}

.batch-operations {
  pointer-events: auto;
}

.batch-operations[aria-hidden="true"] {
  pointer-events: none;
}

.batch-copy-menu {
  display: flex;
  min-width: 130px;
}

.history-state {
  display: grid;
  min-height: 300px;
  place-items: center;
  align-content: center;
  gap: 10px;
  padding: 40px 20px;
  color: var(--color-text-secondary);
  text-align: center;
}

.history-state h4,
.history-state p {
  margin: 0;
}

.history-state h4 {
  color: var(--color-text-primary);
  font-size: 1.05rem;
}

.history-state .tailwind-btn {
  margin-top: 6px;
  text-decoration: none;
}

.state-icon {
  width: 42px;
  height: 42px;
  color: var(--color-text-tertiary);
}

.history-card .thumb-wrap {
  width: 100%;
  padding: 0;
  border: 0;
  color: inherit;
}

.history-card .thumb-wrap img {
  width: 100%;
  height: 140px;
  object-fit: cover;
}

.history-card .thumb-preview-button {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  color: inherit;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.history-card .thumb-preview-button:focus-visible {
  outline: 3px solid var(--color-primary);
  outline-offset: -3px;
}

.storage-badge {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgb(44 62 80 / 82%);
  color: #fff;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  pointer-events: none;
}

.history-card .delete-btn:focus-visible {
  opacity: 1;
  transform: scale(1);
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.history-card .checkbox-abs input[type="checkbox"] {
  width: 18px;
  height: 18px;
  cursor: pointer;
  accent-color: var(--color-primary);
}

.history-card .checkbox-abs label {
  position: absolute;
  inset: 4px;
  border-radius: 5px;
  pointer-events: none;
}

.history-card .link-input input {
  width: 100%;
  min-width: 0;
  color: var(--color-text-primary);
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

.history-card .format-row {
  gap: 5px;
}

.history-card .format-btn-small {
  flex: 1 1 0;
  min-width: 0;
  padding: 7px 2px;
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
}

.pagination-btn {
  background: var(--color-card-bg);
  border-color: var(--color-border);
  color: var(--color-text-secondary);
}

.pagination-btn:hover:not(.disabled):not(:disabled) {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.pagination-btn.active {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: #fff;
}

.pagination-info {
  color: var(--color-text-secondary);
}

@keyframes history-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .history-header {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .history-header-actions {
    justify-content: space-between;
  }

  .batch-actions-content {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 10px;
  }

  .batch-operations {
    width: 100%;
    justify-content: flex-end;
  }

  .images-grid {
    padding-inline: 0;
  }
}

@media (max-width: 480px) {
  .history-header h3 {
    font-size: 1.1rem;
  }

  .history-count {
    font-size: 0.8rem;
  }

  .batch-btn {
    padding: 8px 10px;
  }

  .pagination-btn {
    min-width: 38px;
    padding: 0.4rem 0.65rem;
  }
}

@media (hover: none) {
  .history-card .delete-btn {
    opacity: 0.82;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation-duration: 1.8s;
  }
}
</style>
