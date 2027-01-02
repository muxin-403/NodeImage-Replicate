<script setup lang="ts">
import { CheckCircle2, Database, HardDrive, LoaderCircle, PlugZap, Save, ShieldAlert } from 'lucide-vue-next'
import { onMounted, reactive, ref } from 'vue'
import { toast } from '@/lib/notify'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CardContent from '@/components/ui/CardContent.vue'
import CardDescription from '@/components/ui/CardDescription.vue'
import CardHeader from '@/components/ui/CardHeader.vue'
import CardTitle from '@/components/ui/CardTitle.vue'
import Input from '@/components/ui/Input.vue'
import Label from '@/components/ui/Label.vue'
import Switch from '@/components/ui/Switch.vue'
import { api } from '@/lib/api'
import type { StorageConfig } from '@/lib/types'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const config = ref<StorageConfig | null>(null)
const passwordSet = ref(false)
const environmentLocked = ref(false)
const remoteImages = ref(0)
const form = reactive({
  active: 'local' as 'local' | 'webdav',
  url: '',
  rootPath: '',
  username: '',
  password: '',
  allowPrivateNetwork: false,
})

function applyConfig(value: StorageConfig) {
  config.value = value
  form.active = value.active === 'webdav' ? 'webdav' : 'local'
  form.url = value.webdav?.url || ''
  form.rootPath = value.webdav?.rootPath || ''
  form.username = value.webdav?.username || ''
  form.password = ''
  form.allowPrivateNetwork = !!value.webdav?.allowPrivateNetwork
  passwordSet.value = !!value.webdav?.passwordSet
  environmentLocked.value = !!value.environmentLocked
  remoteImages.value = value.remoteImages || 0
}

function payload() {
  return {
    active: form.active,
    webdav: {
      url: form.url.trim(),
      rootPath: form.rootPath.trim(),
      username: form.username.trim(),
      ...(form.password ? { password: form.password } : {}),
      allowPrivateNetwork: form.allowPrivateNetwork,
    },
  }
}

async function load() {
  loading.value = true
  try {
    applyConfig(await api.storageConfig())
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '获取存储配置失败')
  } finally {
    loading.value = false
  }
}

async function testConnection() {
  testing.value = true
  try {
    const result = await api.testStorage(payload())
    toast.success(result.message || '连接测试成功')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '连接测试失败')
  } finally {
    testing.value = false
  }
}

async function save() {
  if (form.active === 'webdav' && (!form.url.trim() || !form.username.trim() || (!passwordSet.value && !form.password))) {
    toast.error('请完整填写 WebDAV 地址、用户名和密码')
    return
  }
  if (config.value && form.active !== config.value.active) {
    const message = form.active === 'webdav'
      ? '切换后新上传图片将写入 WebDAV，历史本地图片仍可访问。确定启用吗？'
      : '切换后新上传图片将写入本地，历史 WebDAV 图片仍通过代理访问。确定启用吗？'
    if (!await ui.confirm({
      title: '切换图片存储',
      description: message,
      confirmText: '切换存储',
    })) return
  }
  saving.value = true
  try {
    const response = await api.saveStorageConfig(payload())
    applyConfig(response.storage)
    toast.success(response.message || '存储设置已保存')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存存储设置失败')
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <Card id="storage">
    <CardHeader>
      <div class="flex flex-wrap items-center gap-2">
        <CardTitle class="flex items-center gap-2">
          <Database class="size-5 text-primary" />
          图片存储
        </CardTitle>
        <Badge v-if="config" :variant="config.active === 'webdav' ? 'success' : 'secondary'">
          {{ config.active === 'webdav' ? 'WebDAV' : '本地存储' }}
        </Badge>
        <Badge v-if="remoteImages" variant="outline">{{ remoteImages }} 张远程图片</Badge>
      </div>
      <CardDescription>
        图片始终通过本站 <code class="rounded bg-muted px-1 py-0.5">/uploads/</code> 地址代理，浏览器不会获得 WebDAV 后端地址。
      </CardDescription>
    </CardHeader>
    <CardContent>
      <div v-if="loading" class="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <LoaderCircle class="size-4 animate-spin" />
        正在读取存储配置…
      </div>
      <div v-else class="space-y-6">
        <div class="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            class="flex items-start gap-3 rounded-xl border p-4 text-left transition-colors"
            :class="form.active === 'local' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/40'"
            :disabled="environmentLocked"
            @click="form.active = 'local'"
          >
            <HardDrive class="mt-0.5 size-5 text-primary" />
            <span>
              <span class="block text-sm font-semibold">本地存储</span>
              <span class="mt-1 block text-xs leading-5 text-muted-foreground">文件保存在挂载的 uploads 目录，性能最佳。</span>
            </span>
          </button>
          <button
            type="button"
            class="flex items-start gap-3 rounded-xl border p-4 text-left transition-colors"
            :class="form.active === 'webdav' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/40'"
            :disabled="environmentLocked"
            @click="form.active = 'webdav'"
          >
            <Database class="mt-0.5 size-5 text-primary" />
            <span>
              <span class="block text-sm font-semibold">WebDAV</span>
              <span class="mt-1 block text-xs leading-5 text-muted-foreground">原图和缩略图写入远端，由服务端使用凭据代理读取。</span>
            </span>
          </button>
        </div>

        <div v-if="form.active === 'webdav'" class="space-y-5 rounded-xl border bg-muted/15 p-4 sm:p-5">
          <div class="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/8 p-3 text-xs leading-5 text-amber-800 dark:text-amber-200">
            <ShieldAlert class="mt-0.5 size-4 shrink-0" />
            修改已有 WebDAV 图片使用的地址或根目录会导致历史图片失联。建议仅在首次启用前填写，之后只轮换用户名和密码。
          </div>
          <div class="space-y-2">
            <Label for="webdav-endpoint">WebDAV 地址</Label>
            <Input id="webdav-endpoint" v-model="form.url" :disabled="environmentLocked" placeholder="https://dav.example.com/remote.php/dav/files/user" autocomplete="url" />
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <Label for="webdav-root">远程根目录</Label>
              <Input id="webdav-root" v-model="form.rootPath" :disabled="environmentLocked" placeholder="nodeimage" />
            </div>
            <div class="space-y-2">
              <Label for="webdav-username">用户名</Label>
              <Input id="webdav-username" v-model="form.username" :disabled="environmentLocked" autocomplete="username" />
            </div>
          </div>
          <div class="space-y-2">
            <Label for="webdav-password">密码 / 应用密码</Label>
            <Input
              id="webdav-password"
              v-model="form.password"
              :disabled="environmentLocked"
              type="password"
              autocomplete="new-password"
              :placeholder="passwordSet ? '已配置，留空则保持不变' : '请输入 WebDAV 密码'"
            />
            <p v-if="passwordSet" class="text-xs text-muted-foreground">服务器已保存密码，页面不会读取或显示原值。</p>
          </div>
          <div class="flex items-center justify-between gap-4 rounded-lg border bg-background/60 p-3">
            <div>
              <div class="text-sm font-medium">允许私网 WebDAV 地址</div>
              <div class="mt-0.5 text-xs text-muted-foreground">仅用于可信 NAS / 局域网。开启前请确认地址由管理员控制。</div>
            </div>
            <Switch v-model="form.allowPrivateNetwork" :disabled="environmentLocked" />
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button v-if="form.active === 'webdav'" variant="outline" :disabled="testing || environmentLocked" @click="testConnection">
            <LoaderCircle v-if="testing" class="size-4 animate-spin" />
            <PlugZap v-else class="size-4" />
            测试连接
          </Button>
          <Button :disabled="saving || environmentLocked" @click="save">
            <LoaderCircle v-if="saving" class="size-4 animate-spin" />
            <Save v-else class="size-4" />
            保存存储设置
          </Button>
          <span v-if="config?.webdav.configured" class="ml-auto inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 class="size-3.5" />
            WebDAV 配置完整
          </span>
          <span v-if="environmentLocked" class="ml-auto text-xs text-muted-foreground">存储配置由环境变量锁定</span>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
