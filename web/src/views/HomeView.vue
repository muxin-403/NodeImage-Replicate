<script setup lang="ts">
import { CheckCircle2, ClipboardCopy, ImageIcon, Sparkles, Upload, XCircle } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import UploadDropzone from '@/components/upload/UploadDropzone.vue'
import ResultCard from '@/components/upload/ResultCard.vue'
import ImagePreviewDialog from '@/components/history/ImagePreviewDialog.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Progress from '@/components/ui/Progress.vue'
import { api } from '@/lib/api'
import { linkValue, type LinkFormat } from '@/lib/links'
import type { Stats, UploadResult } from '@/lib/types'
import { copyText } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { usePreferencesStore } from '@/stores/preferences'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const branding = useBrandingStore()
const preferences = usePreferencesStore()
const ui = useUiStore()
const results = ref<UploadResult[]>([])
const uploading = ref(false)
const progress = ref(0)
const currentFile = ref('')
const stats = ref<Stats | null>(null)
const previewOpen = ref(false)
const previewItem = ref<UploadResult | null>(null)
const allowed = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/avif'])

const canUpload = computed(() => auth.user && !uploading.value)
const remaining = computed(() => {
  if (!auth.user?.dailyUploadLimit) return null
  return Math.max(0, auth.user.dailyUploadLimit - (auth.user.dailyUploads || 0))
})

async function loadStats() {
  try {
    stats.value = await api.stats()
  } catch {
    stats.value = null
  }
}

async function handleFiles(files: File[]) {
  if (!auth.user) {
    ui.openLogin()
    toast.info('请先登录后上传')
    return
  }
  const supported = files.filter((file) => allowed.has(file.type))
  if (!supported.length) {
    toast.error('请选择支持的图片格式')
    return
  }
  if (supported.length !== files.length) {
    toast.warning('已忽略不支持的文件')
  }
  uploading.value = true
  progress.value = 0
  try {
    for (const [index, file] of supported.entries()) {
      if (file.size > branding.branding.uploadMaxFileBytes) {
        toast.error(`${file.name} 超过大小限制`)
        continue
      }
      currentFile.value = file.name
      progress.value = Math.round((index / supported.length) * 100)
      const form = new FormData()
      form.append('image', file)
      form.append('compressToWebp', String(preferences.compressToWebp))
      form.append('webpQuality', String(preferences.webpQuality))
      form.append('autoWatermark', String(preferences.autoWatermark))
      form.append('watermarkContent', preferences.watermarkContent)
      form.append('autoCopyLink', String(preferences.autoCopyLink))
      form.append('autoDelete', String(preferences.autoDelete))
      form.append('deleteDays', String(preferences.deleteDays))
      try {
        const response = await api.uploadImage(form)
        const result = { ...response, filename: file.name }
        results.value.unshift(result)
        if (preferences.autoCopyLink) {
          await copyText(response.url)
          toast.success(`${file.name} 上传完成，直链已复制`)
        } else {
          toast.success(`${file.name} 上传完成`)
        }
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : '上传失败'}`)
      }
      progress.value = Math.round(((index + 1) / supported.length) * 100)
    }
    await auth.refresh()
    await loadStats()
  } finally {
    uploading.value = false
    currentFile.value = ''
    window.setTimeout(() => { progress.value = 0 }, 700)
  }
}

function onPaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'))
  if (files.length) {
    event.preventDefault()
    void handleFiles(files)
  }
}

async function copyAll(format: LinkFormat) {
  const text = results.value.map((item) => linkValue(item, format)).join('\n')
  await copyText(text)
  toast.success(`已复制 ${results.value.length} 条链接`)
}

function openPreview(item: UploadResult) {
  previewItem.value = item
  previewOpen.value = true
}

onMounted(() => {
  window.addEventListener('paste', onPaste)
  void loadStats()
})

onBeforeUnmount(() => window.removeEventListener('paste', onPaste))
</script>

<template>
  <div class="page-shell">
    <section class="mx-auto max-w-4xl text-center">
      <Badge variant="outline" class="mb-5 bg-card/65 px-3 py-1">
        <Sparkles class="mr-1.5 size-3.5 text-primary" />
        简洁、可靠的个人图床
      </Badge>
      <h1 class="text-balance text-4xl font-black tracking-tight sm:text-6xl">
        图片上传，
        <span class="bg-gradient-to-r from-primary via-sky-500 to-cyan-400 bg-clip-text text-transparent">快人一步</span>
      </h1>
      <p class="mx-auto mt-5 max-w-2xl text-balance text-base leading-7 text-muted-foreground sm:text-lg">
        拖拽、粘贴或选择图片，自动生成直链、HTML、Markdown 和 BBCode。WebDAV 由服务端安全代理，图片地址始终使用本站域名。
      </p>
      <div v-if="auth.user" class="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">今日已上传 {{ auth.user.dailyUploads || 0 }}</Badge>
        <Badge v-if="remaining !== null" variant="secondary">剩余 {{ remaining }} 次</Badge>
        <Badge v-if="stats" variant="secondary">站点共 {{ stats.total }} 张</Badge>
      </div>
    </section>

    <section class="mx-auto mt-10 max-w-5xl">
      <UploadDropzone
        :max-bytes="branding.branding.uploadMaxFileBytes"
        :disabled="uploading"
        @files="handleFiles"
      />

      <div v-if="uploading || progress > 0" class="mt-5 rounded-xl border bg-card/75 p-4 shadow-sm">
        <div class="mb-2 flex items-center justify-between gap-3 text-sm">
          <span class="flex min-w-0 items-center gap-2">
            <Upload class="size-4 shrink-0 text-primary" />
            <span class="truncate">{{ currentFile || '正在完成上传…' }}</span>
          </span>
          <span class="shrink-0 text-xs text-muted-foreground">{{ progress }}%</span>
        </div>
        <Progress :value="progress" />
      </div>
    </section>

    <section v-if="results.length" class="mx-auto mt-12 max-w-6xl">
      <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="flex items-center gap-2 text-xl font-bold">
            <CheckCircle2 class="size-5 text-emerald-500" />
            最近上传
          </h2>
          <p class="mt-1 text-sm text-muted-foreground">本次会话共 {{ results.length }} 张图片</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" @click="copyAll('direct')">
            <ClipboardCopy class="size-3.5" />
            复制全部直链
          </Button>
          <Button variant="outline" size="sm" @click="copyAll('markdown')">复制 Markdown</Button>
          <Button variant="ghost" size="sm" @click="results = []">
            <XCircle class="size-3.5" />
            清空
          </Button>
        </div>
      </div>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ResultCard v-for="item in results" :key="item.id" :item="item" @preview="openPreview" />
      </div>
    </section>

    <section v-else class="mx-auto mt-12 grid max-w-5xl gap-3 sm:grid-cols-3">
      <div class="rounded-xl border bg-card/55 p-5">
        <ImageIcon class="size-5 text-primary" />
        <h3 class="mt-3 font-semibold">多格式链接</h3>
        <p class="mt-1 text-sm leading-6 text-muted-foreground">一键复制直链、HTML、Markdown 或论坛 BBCode。</p>
      </div>
      <div class="rounded-xl border bg-card/55 p-5">
        <Upload class="size-5 text-primary" />
        <h3 class="mt-3 font-semibold">批量上传</h3>
        <p class="mt-1 text-sm leading-6 text-muted-foreground">支持点击选择、拖拽和剪贴板粘贴，多文件顺序处理。</p>
      </div>
      <div class="rounded-xl border bg-card/55 p-5">
        <Sparkles class="size-5 text-primary" />
        <h3 class="mt-3 font-semibold">上传前优化</h3>
        <p class="mt-1 text-sm leading-6 text-muted-foreground">可选 WebP 压缩、质量调节与水印，兼顾清晰度和体积。</p>
      </div>
    </section>

    <ImagePreviewDialog
      v-model:open="previewOpen"
      :src="previewItem?.url"
      :alt="previewItem?.filename || '图片预览'"
    />
  </div>
</template>
