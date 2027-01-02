<script setup lang="ts">
import { Check, ClipboardCopy, KeyRound, RefreshCw, Terminal, Upload, Trash2, List } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CardContent from '@/components/ui/CardContent.vue'
import CardDescription from '@/components/ui/CardDescription.vue'
import CardHeader from '@/components/ui/CardHeader.vue'
import CardTitle from '@/components/ui/CardTitle.vue'
import Input from '@/components/ui/Input.vue'
import { api } from '@/lib/api'
import { copyText } from '@/lib/utils'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const apiKey = ref('')
const loading = ref(false)
const regenerating = ref(false)
const revealed = ref(false)
const copied = ref(false)
const origin = window.location.origin

const maskedKey = computed(() => apiKey.value ? `${apiKey.value.slice(0, 8)}${'•'.repeat(18)}${apiKey.value.slice(-6)}` : '')
const examples = computed(() => ({
  upload: `curl -X POST "${origin}/api/upload" \\
  -H "X-API-Key: ${apiKey.value || 'YOUR_API_KEY'}" \\
  -F "image=@/path/to/image.jpg"`,
  list: `curl "${origin}/api/v1/list?page=1&limit=50" \\
  -H "X-API-Key: ${apiKey.value || 'YOUR_API_KEY'}"`,
  delete: `curl -X DELETE "${origin}/api/v1/delete/IMAGE_ID" \\
  -H "X-API-Key: ${apiKey.value || 'YOUR_API_KEY'}"`,
}))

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
  await copyText(value)
  toast.success(message)
}

async function copyKey() {
  await copy(apiKey.value, 'API Key 已复制')
  copied.value = true
  window.setTimeout(() => { copied.value = false }, 1200)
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
    toast.success('API Key 已重新生成')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '重新生成失败')
  } finally {
    regenerating.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page-shell max-w-5xl">
    <div>
      <Badge variant="outline" class="mb-3">
        <Terminal class="mr-1.5 size-3.5" />
        开发者接口
      </Badge>
      <h1 class="text-3xl font-bold tracking-tight">API 文档</h1>
      <p class="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        使用 API Key 调用上传、列表和删除接口。所有返回的图片地址都通过本站程序代理，不会暴露底层存储地址。
      </p>
    </div>

    <Card class="mt-7 overflow-hidden">
      <CardHeader class="border-b bg-muted/25">
        <CardTitle class="flex items-center gap-2">
          <KeyRound class="size-5 text-primary" />
          API Key
        </CardTitle>
        <CardDescription>请像保管密码一样保管此密钥。请求时放在 X-API-Key 请求头中。</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4 p-6">
        <div class="flex flex-wrap gap-2">
          <Input
            :value="revealed ? apiKey : maskedKey"
            readonly
            class="min-w-64 flex-1 font-mono text-xs"
            @focus="($event.target as HTMLInputElement).select()"
          />
          <Button variant="outline" :disabled="loading" @click="revealed = !revealed">
            {{ revealed ? '隐藏' : '显示' }}
          </Button>
          <Button :disabled="!apiKey" @click="copyKey">
            <Check v-if="copied" class="size-4" />
            <ClipboardCopy v-else class="size-4" />
            复制
          </Button>
          <Button variant="destructive" :disabled="regenerating" @click="regenerate">
            <RefreshCw :class="['size-4', regenerating && 'animate-spin']" />
            重新生成
          </Button>
        </div>
        <p class="text-xs text-muted-foreground">调用示例已自动填入当前密钥；分享截图前请先隐藏或重新生成。</p>
      </CardContent>
    </Card>

    <div class="mt-6 space-y-4">
      <Card v-for="entry in [
        { icon: Upload, method: 'POST', path: '/api/upload', title: '上传图片', desc: 'multipart/form-data，文件字段名为 image。', value: examples.upload },
        { icon: List, method: 'GET', path: '/api/v1/list', title: '图片列表', desc: '分页获取当前 API Key 所属用户的图片。', value: examples.list },
        { icon: Trash2, method: 'DELETE', path: '/api/v1/delete/{image_id}', title: '删除图片', desc: '按图片 ID 删除当前用户拥有的图片。', value: examples.delete },
      ]" :key="entry.path">
        <CardHeader>
          <div class="flex flex-wrap items-center gap-2">
            <component :is="entry.icon" class="size-5 text-primary" />
            <CardTitle>{{ entry.title }}</CardTitle>
            <Badge variant="secondary" class="font-mono">{{ entry.method }}</Badge>
            <code class="text-xs text-muted-foreground">{{ entry.path }}</code>
          </div>
          <CardDescription>{{ entry.desc }}</CardDescription>
        </CardHeader>
        <CardContent>
          <div class="group relative overflow-hidden rounded-xl border bg-slate-950 text-slate-100 shadow-inner">
            <pre class="overflow-x-auto p-4 pr-14 text-xs leading-6"><code>{{ entry.value }}</code></pre>
            <Button variant="secondary" size="icon" class="absolute right-2 top-2 size-8" aria-label="复制命令" @click="copy(entry.value)">
              <ClipboardCopy class="size-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
