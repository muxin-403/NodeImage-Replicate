<script setup lang="ts">
import { Settings as SettingsIcon, UploadCloud } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import ImagePreviewDialog from '@/components/history/ImagePreviewDialog.vue'
import ResultCard from '@/components/upload/ResultCard.vue'
import { api, ApiError } from '@/lib/api'
import {
  IMAGE_MAX_EDGE,
  optimizeImageForUpload,
  SUPPORTED_IMAGE_TYPES,
  type PreparedUploadImage,
} from '@/lib/image-optimizer'
import { linkValue, type LinkFormat } from '@/lib/links'
import { toast } from '@/lib/notify'
import type { UploadResult } from '@/lib/types'
import { runUploadQueue, type UploadQueueSnapshot } from '@/lib/upload-queue'
import { copyText, formatBytes } from '@/lib/utils'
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
const activeUploads = ref<UploadQueueSnapshot['activeItems']>([])
const previewOpen = ref(false)
const previewItem = ref<UploadResult | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const settingsFlipped = ref(false)
const dragging = ref(false)
let dragDepth = 0
let progressResetTimer: number | undefined

const maxUploadLabel = computed(() => formatBytes(branding.branding.uploadMaxFileBytes))
const remaining = computed(() => {
  if (!auth.user?.dailyUploadLimit) return null
  return Math.max(0, auth.user.dailyUploadLimit - (auth.user.dailyUploads || 0))
})
const uploadStatus = computed(() => {
  if (!activeUploads.value.length) return uploading.value ? '正在完成上传…' : '上传完成'
  const labels = activeUploads.value.map(item => item.label).join('、')
  if (activeUploads.value.some(item => item.phase === 'optimizing')) return `正在优化 ${labels}`
  if (activeUploads.value.some(item => item.phase === 'retrying')) return `正在重试 ${labels}`
  return `正在上传 ${labels}`
})
const qualityLabel = computed(() => preferences.webpQuality >= 90
  ? '高质量'
  : preferences.webpQuality >= 70 ? '平衡' : '体积优先')
const showProgress = computed(() => uploading.value || progress.value > 0)

function persistPreferences() {
  preferences.persist()
}

async function loadStats() {
  try {
    const stats = await api.stats()
    window.dispatchEvent(new CustomEvent('nodeimage:stats', { detail: stats.total }))
  } catch {
    // Header statistics are non-critical.
  }
}

async function prepareImage(
  file: File,
  report: (progress: { phase?: 'optimizing' | 'uploading'; loaded?: number; total?: number }) => void,
): Promise<PreparedUploadImage> {
  if (preferences.compressToWebp && !preferences.autoWatermark) {
    report({ phase: 'optimizing' })
    return optimizeImageForUpload(file, {
      enabled: true,
      quality: preferences.webpQuality / 100,
      maxEdge: IMAGE_MAX_EDGE,
    })
  }
  return {
    file,
    clientOptimized: false,
    serverCompression: preferences.compressToWebp,
    reason: preferences.autoWatermark ? 'server-watermark' : 'disabled',
    originalSize: file.size,
  }
}

function shouldRetryUpload(error: unknown, attempt: number) {
  if (attempt > 0 || !(error instanceof ApiError)) return false
  if (error.status === 429) return error.message === 'UPLOAD_BUSY'
  return error.status === 0 || error.status === 503 || error.status >= 500
}

async function handleFiles(files: File[]) {
  if (uploading.value) {
    toast.info('当前批次仍在处理，请稍后再添加图片')
    return
  }
  if (!auth.user) {
    ui.openLogin()
    toast.info('请先登录后上传')
    return
  }
  const supported = files.filter(file => SUPPORTED_IMAGE_TYPES.has(file.type))
  if (!supported.length) {
    toast.error('请选择支持的图片格式')
    return
  }
  if (supported.length !== files.length) toast.warning('已忽略不支持的文件')

  const accepted = supported.filter((file) => {
    if (file.size <= branding.branding.uploadMaxFileBytes) return true
    toast.error(`${file.name} 超过大小限制`)
    return false
  })
  if (!accepted.length) return

  const available = remaining.value
  if (available !== null && available <= 0) {
    toast.error('今日上传额度已用完')
    return
  }
  const uploadFiles = available === null ? accepted : accepted.slice(0, available)
  if (uploadFiles.length < accepted.length) {
    toast.warning(`受今日剩余额度限制，本次只处理前 ${uploadFiles.length} 张图片`)
  }

  if (progressResetTimer) {
    window.clearTimeout(progressResetTimer)
    progressResetTimer = undefined
  }
  uploading.value = true
  progress.value = 0
  activeUploads.value = []
  try {
    const queued = uploadFiles.map((file, index) => {
      let preparedPromise: Promise<PreparedUploadImage> | undefined
      let form: FormData | undefined
      return {
        id: `${Date.now()}-${index}-${file.name}`,
        label: file.name,
        size: file.size,
        run: async (report: Parameters<typeof prepareImage>[1]) => {
          preparedPromise ||= prepareImage(file, report)
          const prepared = await preparedPromise
          if (!form) {
            form = new FormData()
            form.append('image', prepared.file)
            form.append('clientOptimized', String(prepared.clientOptimized))
            form.append('compressToWebp', String(prepared.serverCompression))
            form.append('webpQuality', String(preferences.webpQuality))
            form.append('autoWatermark', String(preferences.autoWatermark))
            form.append('watermarkContent', preferences.watermarkContent)
            form.append('autoCopyLink', String(preferences.autoCopyLink))
            form.append('autoDelete', String(preferences.autoDelete))
            form.append('deleteDays', String(preferences.deleteDays))
          }
          report({ phase: 'uploading', loaded: 0, total: prepared.file.size })
          const response = await api.uploadImageWithProgress(form, (loaded, total) => {
            report({ phase: 'uploading', loaded, total })
          })
          return { response, originalName: file.name }
        },
      }
    })

    await runUploadQueue(queued, {
      concurrency: 2,
      maxRetries: 1,
      retryDelayMs: 800,
      shouldRetry: shouldRetryUpload,
      onSnapshot(snapshot) {
        progress.value = snapshot.percent
        activeUploads.value = snapshot.activeItems
      },
      async onResult({ response, originalName }) {
        results.value.unshift({ ...response, filename: originalName })
        toast.success(`${originalName} 上传完成`)
        if (preferences.autoCopyLink) {
          try {
            await copyText(response.url)
            toast.success('直链已复制')
          } catch {
            toast.warning('自动复制失败，请在上传结果中手动复制')
          }
        }
      },
      onError(error, item) {
        toast.error(`${item.label}: ${error instanceof Error ? error.message : '上传失败'}`)
      },
    })
    progress.value = 100
    await Promise.allSettled([auth.refresh(), loadStats()])
  } finally {
    uploading.value = false
    activeUploads.value = []
    progressResetTimer = window.setTimeout(() => {
      progress.value = 0
      progressResetTimer = undefined
    }, 700)
  }
}

function chooseFiles() {
  if (!auth.user) {
    ui.openLogin()
    return
  }
  if (!uploading.value) fileInput.value?.click()
}

function onFileInput(event: Event) {
  const target = event.target as HTMLInputElement
  void handleFiles(Array.from(target.files || []))
  target.value = ''
}

function onDragEnter() {
  dragDepth += 1
  dragging.value = true
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragging.value = false
}

function onDrop(event: DragEvent) {
  dragDepth = 0
  dragging.value = false
  void handleFiles(Array.from(event.dataTransfer?.files || []))
}

function onPaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'))
  if (files.length) {
    event.preventDefault()
    void handleFiles(files)
  }
}

async function copyAll(format: LinkFormat) {
  const text = results.value.map(item => linkValue(item, format)).join('\n')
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

onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  if (progressResetTimer) window.clearTimeout(progressResetTimer)
})
</script>

<template>
  <div class="flip-card">
    <div class="flip-card-inner" :class="{ flipped: settingsFlipped }">
      <div
        class="upload-area"
        :class="{ hovering: dragging, dragover: dragging }"
        @click="chooseFiles"
        @dragenter.prevent="onDragEnter"
        @dragover.prevent
        @dragleave.prevent="onDragLeave"
        @drop.prevent="onDrop"
      >
        <button
          class="card-corner-btn"
          type="button"
          aria-label="打开上传设置"
          title="上传设置"
          @click.stop="settingsFlipped = true"
        >
          <SettingsIcon />
        </button>
        <div class="upload-content">
          <div class="folder-container">
            <div class="folder">
              <div class="front-side">
                <div class="tip"></div>
                <div class="cover"></div>
              </div>
              <div class="back-side cover"></div>
            </div>
          </div>
          <h3>{{ uploading ? '正在处理图片…' : '点击或拖拽上传图片' }}</h3>
          <p>
            支持 JPG、JPEG、PNG、GIF、WebP、AVIF 等格式，
            单文件最大 {{ maxUploadLabel }}
          </p>
          <p v-if="remaining !== null" class="upload-quota">今日剩余 {{ remaining }} 次上传额度</p>
          <p class="paste-hint">
            你也可以直接 <kbd>Ctrl</kbd> + <kbd>V</kbd> 粘贴剪贴板中的图片
          </p>
          <p v-if="uploading" class="upload-status-text">{{ uploadStatus }}</p>
        </div>
      </div>

      <div class="setting-area" @click.stop>
        <button
          class="card-corner-btn"
          type="button"
          aria-label="返回上传"
          title="返回上传"
          @click="settingsFlipped = false"
        >
          <UploadCloud />
        </button>
        <div class="settings-content">
          <h3><SettingsIcon /> 上传设置</h3>
          <p class="settings-desc">设置保存在当前浏览器，并随每次上传提交。</p>
          <div class="settings-options">
            <section class="setting-group">
              <h4>图片处理</h4>
              <label class="checkbox-container">
                <input v-model="preferences.compressToWebp" type="checkbox" @change="persistPreferences" />
                <span class="checkmark"></span>
                <span class="setting-label">
                  <span class="setting-title">压缩并转换为 WebP</span>
                  <span class="setting-desc">最长边 1920；动画和收益不足的图片保留原格式</span>
                </span>
              </label>
              <div class="quality-slider-wrapper" :class="{ disabled: !preferences.compressToWebp }">
                <div class="quality-slider-container">
                  <span class="quality-label">
                    压缩质量：<strong>{{ preferences.webpQuality }}</strong> · {{ qualityLabel }}
                  </span>
                  <input
                    v-model.number="preferences.webpQuality"
                    class="quality-slider"
                    type="range"
                    min="10"
                    max="100"
                    :disabled="!preferences.compressToWebp"
                    @change="persistPreferences"
                  />
                </div>
              </div>
            </section>

            <section class="setting-group">
              <h4>水印设置</h4>
              <label class="checkbox-container">
                <input v-model="preferences.autoWatermark" type="checkbox" @change="persistPreferences" />
                <span class="checkmark"></span>
                <span class="setting-label">
                  <span class="setting-title">自动添加文字水印</span>
                  <span class="setting-desc">开启后由服务端完成最终处理</span>
                </span>
              </label>
              <div class="watermark-suboptions" :class="{ disabled: !preferences.autoWatermark }">
                <label class="setting-title" for="watermark-content">水印内容</label>
                <input
                  id="watermark-content"
                  v-model="preferences.watermarkContent"
                  class="text-input full-input"
                  maxlength="256"
                  placeholder="例如：example.com"
                  @change="persistPreferences"
                />
              </div>
            </section>

            <section class="setting-group">
              <h4>便捷功能</h4>
              <label class="checkbox-container">
                <input v-model="preferences.autoCopyLink" type="checkbox" @change="persistPreferences" />
                <span class="checkmark"></span>
                <span class="setting-label">
                  <span class="setting-title">上传成功自动复制直链</span>
                  <span class="setting-desc">图片上传后自动写入剪贴板</span>
                </span>
              </label>
              <div class="checkbox-with-input">
                <label class="checkbox-container">
                  <input v-model="preferences.autoDelete" type="checkbox" @change="persistPreferences" />
                  <span class="checkmark"></span>
                  <span class="setting-label">
                    <span class="setting-title">自动删除上传文件</span>
                    <span class="setting-desc">到期后由服务端自动清理</span>
                  </span>
                </label>
                <div v-if="preferences.autoDelete" class="days-input-inline">
                  <input
                    v-model.number="preferences.deleteDays"
                    type="number"
                    min="1"
                    max="365"
                    aria-label="保留天数"
                    @change="persistPreferences"
                  />
                  <span>天</span>
                </div>
              </div>
            </section>
          </div>
          <div class="settings-footer">
            <small>设置仅保存在当前浏览器</small>
          </div>
        </div>
      </div>
    </div>
    <input
      ref="fileInput"
      class="visually-hidden-input"
      type="file"
      multiple
      accept="image/png,image/apng,image/jpeg,image/jpg,image/gif,image/webp,image/avif"
      @change="onFileInput"
    />
  </div>

  <div v-if="results.length" class="result-section">
    <div v-if="results.length >= 2" class="copy-all-bar">
      <div class="copy-all-group">
        <button class="copy-pill pill-direct" type="button" @click="copyAll('direct')">复制全部直链</button>
        <button class="copy-pill pill-html" type="button" @click="copyAll('html')">复制全部 HTML</button>
        <button class="copy-pill pill-md" type="button" @click="copyAll('markdown')">复制全部 Markdown</button>
        <button class="copy-pill pill-bb" type="button" @click="copyAll('bbcode')">复制全部 BB</button>
      </div>
    </div>
    <div class="result-container">
      <ResultCard
        v-for="item in results"
        :key="item.id"
        :item="item"
        @preview="openPreview"
      />
    </div>
  </div>

  <Teleport to="body">
    <div v-if="showProgress" class="progress-overlay">
      <div class="progress-backdrop"></div>
      <div class="progress-content">
        <div class="🤚" aria-label="上传动画" role="img">
          <div class="👉"></div>
          <div class="👉"></div>
          <div class="👉"></div>
          <div class="👉"></div>
          <div class="🌴"></div>
          <div class="👍"></div>
        </div>
        <div class="progress-text">{{ uploadStatus }}</div>
        <div class="progress-bar" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
          <div
            class="progress-bar-inner"
            :style="{ width: `${progress}%`, animation: 'none', transition: 'width .2s ease' }"
          ></div>
        </div>
        <div class="progress-percent">{{ progress }}%</div>
      </div>
    </div>
  </Teleport>

  <ImagePreviewDialog
    v-model:open="previewOpen"
    :src="previewItem?.url"
    :alt="previewItem?.filename || '图片预览'"
  />
</template>

<style scoped>
.visually-hidden-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  clip-path: inset(50%);
}

.upload-quota {
  margin-top: -2px !important;
  color: var(--color-primary) !important;
  font-size: 0.82rem !important;
}

.upload-status-text {
  color: var(--color-primary) !important;
  font-size: 0.82rem !important;
  overflow-wrap: anywhere;
}

.quality-slider-wrapper {
  margin-top: 2px;
}

.quality-slider-wrapper.disabled {
  opacity: 0.55;
}

.watermark-suboptions .text-input {
  margin-top: 5px;
}

.result-section {
  width: 100%;
}

.progress-percent {
  color: #fff;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  text-shadow: 0 1px 4px rgb(0 0 0 / 45%);
}

@media (max-width: 600px) {
  .setting-area {
    padding: 14px 16px;
  }

  .settings-content h3 {
    padding-right: 42px;
  }

  .settings-footer {
    padding-bottom: 4px;
  }
}
</style>
