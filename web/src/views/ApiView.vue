<script setup lang="ts">
import {
  Check,
  ClipboardCopy,
  Eye,
  EyeOff,
  KeyRound,
  List,
  RefreshCw,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from '@/lib/notify'
import { api } from '@/lib/api'
import { copyText } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const apiKey = ref('')
const loading = ref(false)
const regenerating = ref(false)
const revealed = ref(false)
const copiedKey = ref(false)
const copiedEndpoint = ref('')
const origin = window.location.origin

const maskedKey = computed(() => apiKey.value
  ? `${apiKey.value.slice(0, 8)}${'•'.repeat(18)}${apiKey.value.slice(-6)}`
  : '')

const examples = computed(() => ({
  upload: `curl -X POST "${origin}/api/upload" \\
  -H "X-API-Key: ${revealed.value && apiKey.value ? apiKey.value : 'YOUR_API_KEY'}" \\
  -F "image=@/path/to/image.jpg"`,
  list: `curl "${origin}/api/v1/list?page=1&limit=50" \\
  -H "X-API-Key: ${revealed.value && apiKey.value ? apiKey.value : 'YOUR_API_KEY'}"`,
  delete: `curl -X DELETE "${origin}/api/v1/delete/IMAGE_ID" \\
  -H "X-API-Key: ${revealed.value && apiKey.value ? apiKey.value : 'YOUR_API_KEY'}"`,
}))

const endpoints = computed(() => [
  {
    icon: Upload,
    method: 'POST',
    path: '/api/upload',
    title: '上传图片',
    description: '使用 multipart/form-data 上传图片，文件字段名为 image，返回本站直链及多种格式。',
    value: examples.value.upload,
  },
  {
    icon: List,
    method: 'GET',
    path: '/api/v1/list',
    title: '列出图片',
    description: '分页获取当前 API Key 所属用户的图片列表。',
    value: examples.value.list,
  },
  {
    icon: Trash2,
    method: 'DELETE',
    path: '/api/v1/delete/{image_id}',
    title: '删除图片',
    description: '按图片 ID 删除当前用户拥有的图片，删除后无法恢复。',
    value: examples.value.delete,
  },
])

async function load() {
  loading.value = true
  try {
    apiKey.value = (await api.apiKey()).apiKey
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '获取 API Key 失败')
  } finally {
    loading.value = false
  }
}

async function copy(value: string, message = '已复制') {
  try {
    await copyText(value)
    toast.success(message)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '复制失败')
  }
}

async function copyKey() {
  await copy(apiKey.value, 'API Key 已复制')
  copiedKey.value = true
  window.setTimeout(() => { copiedKey.value = false }, 1400)
}

async function copyEndpoint(path: string, value: string) {
  await copy(value, '接口示例已复制')
  copiedEndpoint.value = path
  window.setTimeout(() => {
    if (copiedEndpoint.value === path) copiedEndpoint.value = ''
  }, 1400)
}

async function regenerate() {
  if (!await ui.confirm({
    title: '重新生成 API Key',
    description: '重新生成后旧 API Key 会立即失效，使用旧密钥的客户端将无法继续访问。',
    confirmText: '重新生成',
    destructive: true,
  })) return
  regenerating.value = true
  try {
    apiKey.value = (await api.regenerateApiKey()).apiKey
    revealed.value = false
    toast.success('API Key 已重新生成')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '重新生成失败')
  } finally {
    regenerating.value = false
  }
}

onMounted(load)
watch(() => auth.user?.id, (userId) => {
  if (userId) void load()
})
</script>

<template>
  <section class="api-view">
    <div class="api-container">
      <h3>
        <Terminal class="api-heading-icon" />
        API 接口
      </h3>

      <div class="api-section">
        <h4>
          <KeyRound class="api-section-icon" />
          API 密钥
        </h4>
        <div class="api-key-container">
          <div class="api-key-display">
            <input
              :value="revealed ? apiKey : maskedKey"
              type="text"
              readonly
              aria-label="API Key"
              spellcheck="false"
              autocomplete="off"
              @focus="($event.target as HTMLInputElement).select()"
            />
            <button
              class="tailwind-btn api-key-reveal"
              type="button"
              :disabled="loading || !apiKey"
              :aria-label="revealed ? '隐藏 API Key' : '显示 API Key'"
              @click="revealed = !revealed"
            >
              <EyeOff v-if="revealed" class="api-action-icon" />
              <Eye v-else class="api-action-icon" />
              {{ revealed ? '隐藏' : '显示' }}
            </button>
            <button class="copy-btn" type="button" :disabled="loading || !apiKey" @click="copyKey">
              <Check v-if="copiedKey" class="api-action-icon" />
              <ClipboardCopy v-else class="api-action-icon" />
              {{ copiedKey ? '已复制' : '复制' }}
            </button>
            <button class="regenerate-btn" type="button" :disabled="regenerating" @click="regenerate">
              <RefreshCw class="api-action-icon" :class="{ spinning: regenerating }" />
              {{ regenerating ? '生成中…' : '重新生成' }}
            </button>
          </div>
          <small class="api-key-info">
            密钥默认遮罩显示。请求时放在 X-API-Key 请求头中，请像保管密码一样妥善保管。
          </small>
        </div>
      </div>

      <div class="api-section">
        <h4>
          <Terminal class="api-section-icon" />
          API 文档
        </h4>

        <div v-for="(endpoint, index) in endpoints" :key="endpoint.path" class="api-endpoint">
          <h5>{{ index + 1 }}. {{ endpoint.title }}</h5>
          <div class="endpoint-info">
            <code>{{ endpoint.method }} {{ endpoint.path }}</code>
            <p>{{ endpoint.description }}</p>
          </div>
          <div class="endpoint-details">
            <strong>cURL 示例：</strong>
            <div class="code-block-wrapper">
              <button
                class="copy-curl-btn"
                type="button"
                :aria-label="`复制${endpoint.title}示例`"
                @click="copyEndpoint(endpoint.path, endpoint.value)"
              >
                <Check v-if="copiedEndpoint === endpoint.path" class="api-action-icon" />
                <ClipboardCopy v-else class="api-action-icon" />
                {{ copiedEndpoint === endpoint.path ? '已复制' : '复制' }}
              </button>
              <pre class="code-block"><code>{{ endpoint.value }}</code></pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.api-view {
  padding-bottom: 28px;
}

.api-container {
  box-sizing: border-box;
  padding: 28px 32px 32px;
}

.api-container > h3 {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 22px;
  color: var(--color-text-primary);
  font-size: 1.45rem;
}

.api-heading-icon {
  width: 24px;
  height: 24px;
  color: var(--color-primary);
}

.api-section + .api-section {
  margin-top: 28px;
  padding-top: 24px;
  border-top: 1px solid var(--color-border-light);
}

.api-section h4 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}

.api-section-icon,
.api-action-icon {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
}

.api-key-reveal {
  flex: 0 0 auto;
  border: 1px solid var(--color-border-input);
  background: var(--color-background-light);
}

.copy-curl-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.2s ease, transform 0.2s ease;
}

.copy-curl-btn:hover {
  background: rgba(255, 255, 255, 0.22);
  transform: translateY(-1px);
}

.code-block-wrapper {
  position: relative;
}

.code-block {
  padding-right: 86px !important;
}

.spinning {
  animation: api-spin 0.8s linear infinite;
}

@keyframes api-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 768px) {
  .api-container {
    padding: 20px 15px;
  }

  .api-key-display {
    align-items: stretch;
  }

  .api-key-reveal,
  .copy-btn,
  .regenerate-btn {
    width: 100%;
    justify-content: center;
  }

  .api-key-display input {
    width: 100%;
    box-sizing: border-box;
    font-size: 0.8rem;
  }
}

@media (max-width: 480px) {
  .api-container {
    padding: 18px 12px;
  }

  .api-container > h3 {
    font-size: 1.25rem;
  }

  .endpoint-details {
    padding: 12px;
  }

  .code-block {
    padding: 14px !important;
    padding-top: 48px !important;
    font-size: 0.76rem !important;
  }

  .copy-curl-btn {
    left: 8px;
    right: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation-duration: 2s;
  }

  .copy-curl-btn {
    transition: none;
  }
}
</style>
