<script setup lang="ts">
import {
  ArchiveRestore,
  CloudUpload,
  Download,
  LoaderCircle,
  Play,
  Save,
  TestTube2,
} from 'lucide-vue-next'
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
import { api } from '@/lib/api'
import type { BackupConfig } from '@/lib/types'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const loading = ref(true)
const saving = ref(false)
const testingS3 = ref(false)
const testingWebhook = ref(false)
const downloading = ref(false)
const restoring = ref(false)
const backingUp = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const form = reactive<BackupConfig>({
  intervalHours: 24,
  keepCount: 7,
  s3Endpoint: '',
  s3Region: 'auto',
  s3Bucket: '',
  s3AccessKey: '',
  s3SecretKey: '',
  webhookUrl: '',
})

const providers = [
  { label: '自定义 / 不修改', endpoint: '', region: 'auto' },
  { label: 'Cloudflare R2', endpoint: 'https://<account-id>.r2.cloudflarestorage.com', region: 'auto' },
  { label: 'Backblaze B2', endpoint: 'https://s3.us-west-004.backblazeb2.com', region: 'us-west-004' },
  { label: 'Amazon S3', endpoint: 'https://s3.amazonaws.com', region: 'us-east-1' },
]

function apply(config: BackupConfig) {
  Object.assign(form, config)
}

async function load() {
  loading.value = true
  try {
    apply(await api.backupConfig())
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '获取备份设置失败')
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const response = await api.saveBackupConfig({ ...form })
    apply(response.config)
    toast.success('备份设置已保存')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}

async function testS3() {
  testingS3.value = true
  try {
    const response = await api.testS3()
    toast.success(response.message)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'S3 连接失败')
  } finally {
    testingS3.value = false
  }
}

async function testWebhook() {
  testingWebhook.value = true
  try {
    const response = await api.testWebhook()
    toast.success(response.message)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Webhook 连接失败')
  } finally {
    testingWebhook.value = false
  }
}

async function download() {
  downloading.value = true
  try {
    await api.downloadBackup()
    toast.success('备份文件已开始下载')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '打包备份失败')
  } finally {
    downloading.value = false
  }
}

async function restore(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  if (!await ui.confirm({
    title: '恢复备份',
    description: '恢复会替换当前数据库和本地图片，并注销当前登录。确定继续吗？',
    confirmText: '恢复备份',
    destructive: true,
  })) return
  restoring.value = true
  try {
    const response = await api.restoreBackup(file)
    toast.success(response.message)
    window.setTimeout(() => window.location.assign('/'), 1200)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '恢复备份失败')
  } finally {
    restoring.value = false
  }
}

async function runBackup() {
  backingUp.value = true
  try {
    const response = await api.triggerBackup()
    toast.success(response.message)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '即时备份失败')
  } finally {
    backingUp.value = false
  }
}

function chooseProvider(event: Event) {
  const selected = providers[Number((event.target as HTMLSelectElement).value)]
  if (!selected || !selected.endpoint) return
  form.s3Endpoint = selected.endpoint
  form.s3Region = selected.region
}

onMounted(load)
</script>

<template>
  <Card id="backup">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <CloudUpload class="size-5 text-primary" />
        备份与恢复
      </CardTitle>
      <CardDescription>备份包含 SQLite 数据库和图片对象。远程 S3 / Webhook 是备份目标，不会作为图床存储使用。</CardDescription>
    </CardHeader>
    <CardContent>
      <div v-if="loading" class="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <LoaderCircle class="size-4 animate-spin" />
        正在读取备份设置…
      </div>
      <div v-else class="space-y-6">
        <div class="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
          <div class="space-y-2">
            <Label for="backup-interval">自动备份间隔（小时）</Label>
            <Input id="backup-interval" v-model.number="form.intervalHours" type="number" min="1" max="720" />
          </div>
          <div class="space-y-2">
            <Label for="backup-keep">保留备份数量</Label>
            <Input id="backup-keep" v-model.number="form.keepCount" type="number" min="1" max="365" />
          </div>
        </div>

        <details class="group rounded-xl border">
          <summary class="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
            <div>
              <div class="text-sm font-semibold">S3 兼容备份目标</div>
              <div class="mt-1 text-xs text-muted-foreground">可选。密钥保存后只显示掩码，留空保存会沿用原值。</div>
            </div>
            <Badge variant="outline">{{ form.s3Bucket ? '已填写' : '未配置' }}</Badge>
          </summary>
          <div class="grid gap-4 border-t p-4 sm:grid-cols-2">
            <div class="space-y-2 sm:col-span-2">
              <Label for="s3-provider">服务商预设</Label>
              <select id="s3-provider" class="h-9 w-full rounded-md border bg-background px-3 text-sm" @change="chooseProvider">
                <option v-for="(provider, index) in providers" :key="provider.label" :value="index">{{ provider.label }}</option>
              </select>
            </div>
            <div class="space-y-2 sm:col-span-2">
              <Label for="s3-endpoint">服务地址</Label>
              <Input id="s3-endpoint" v-model="form.s3Endpoint" placeholder="https://...r2.cloudflarestorage.com" />
            </div>
            <div class="space-y-2">
              <Label for="s3-region">区域</Label>
              <Input id="s3-region" v-model="form.s3Region" placeholder="auto" />
            </div>
            <div class="space-y-2">
              <Label for="s3-bucket">存储桶</Label>
              <Input id="s3-bucket" v-model="form.s3Bucket" placeholder="my-backups" />
            </div>
            <div class="space-y-2">
              <Label for="s3-access">Access Key</Label>
              <Input id="s3-access" v-model="form.s3AccessKey" autocomplete="off" placeholder="Access Key ID" />
            </div>
            <div class="space-y-2">
              <Label for="s3-secret">Secret Key</Label>
              <Input id="s3-secret" v-model="form.s3SecretKey" type="password" autocomplete="new-password" placeholder="Secret Access Key" />
            </div>
            <div class="sm:col-span-2">
              <Button variant="outline" :disabled="testingS3" @click="testS3">
                <LoaderCircle v-if="testingS3" class="size-4 animate-spin" />
                <TestTube2 v-else class="size-4" />
                测试 S3 连接
              </Button>
            </div>
          </div>
        </details>

        <details class="rounded-xl border">
          <summary class="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
            <div>
              <div class="text-sm font-semibold">Webhook 备份推送</div>
              <div class="mt-1 text-xs text-muted-foreground">通过 HTTP POST 将 tar.gz 归档发送到自建服务。</div>
            </div>
            <Badge variant="outline">{{ form.webhookUrl ? '已填写' : '未配置' }}</Badge>
          </summary>
          <div class="space-y-3 border-t p-4">
            <div class="space-y-2">
              <Label for="backup-webhook">回调地址</Label>
              <Input id="backup-webhook" v-model="form.webhookUrl" placeholder="https://your-server.com/backup" />
            </div>
            <Button variant="outline" :disabled="testingWebhook" @click="testWebhook">
              <LoaderCircle v-if="testingWebhook" class="size-4 animate-spin" />
              <TestTube2 v-else class="size-4" />
              测试 Webhook
            </Button>
          </div>
        </details>

        <div class="flex flex-wrap gap-2">
          <Button :disabled="saving" @click="save">
            <LoaderCircle v-if="saving" class="size-4 animate-spin" />
            <Save v-else class="size-4" />
            保存备份设置
          </Button>
          <Button variant="outline" :disabled="backingUp" @click="runBackup">
            <LoaderCircle v-if="backingUp" class="size-4 animate-spin" />
            <Play v-else class="size-4" />
            立即备份
          </Button>
        </div>

        <div class="rounded-xl border border-dashed p-4">
          <div class="text-sm font-semibold">手动备份与恢复</div>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            恢复会替换当前数据库和本地图片，并保留服务端回滚目录。WebDAV 对象恢复需要目标存储满足服务端安全条件。
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" :disabled="downloading" @click="download">
              <LoaderCircle v-if="downloading" class="size-4 animate-spin" />
              <Download v-else class="size-4" />
              打包下载备份
            </Button>
            <Button variant="outline" :disabled="restoring" @click="fileInput?.click()">
              <LoaderCircle v-if="restoring" class="size-4 animate-spin" />
              <ArchiveRestore v-else class="size-4" />
              上传恢复备份
            </Button>
            <input ref="fileInput" class="hidden" type="file" accept=".tar.gz,.tgz,application/gzip" @change="restore" />
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
