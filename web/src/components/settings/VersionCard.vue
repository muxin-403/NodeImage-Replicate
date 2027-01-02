<script setup lang="ts">
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-vue-next'
import { onMounted, ref } from 'vue'
import { toast } from '@/lib/notify'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CardContent from '@/components/ui/CardContent.vue'
import CardDescription from '@/components/ui/CardDescription.vue'
import CardHeader from '@/components/ui/CardHeader.vue'
import CardTitle from '@/components/ui/CardTitle.vue'
import { api } from '@/lib/api'
import type { VersionInfo } from '@/lib/types'

const info = ref<VersionInfo | null>(null)
const checking = ref(false)

async function load() {
  try {
    info.value = await api.version()
  } catch {
    info.value = null
  }
}

async function check() {
  checking.value = true
  try {
    info.value = await api.version()
    toast.success(info.value.available ? '发现可用更新' : '当前已是最新版本')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '检查更新失败')
  } finally {
    checking.value = false
  }
}

onMounted(load)
</script>

<template>
  <Card id="version">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <ShieldCheck class="size-5 text-primary" />
        版本信息
      </CardTitle>
      <CardDescription>当前运行版本、构建修订号和更新检查状态。</CardDescription>
    </CardHeader>
    <CardContent>
      <div v-if="info" class="flex flex-wrap items-center gap-3">
        <Badge variant="secondary">当前 {{ info.currentVersion || '未知' }}</Badge>
        <Badge v-if="info.latest" :variant="info.available ? 'success' : 'outline'">
          最新 {{ info.latest.tag }}
        </Badge>
        <code v-if="info.revision" class="text-xs text-muted-foreground">{{ info.revision.slice(0, 12) }}</code>
        <a
          v-if="info.latest?.url"
          :href="info.latest.url"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          查看发布
          <ExternalLink class="size-3" />
        </a>
        <Button variant="outline" size="sm" class="ml-auto" :disabled="checking" @click="check">
          <RefreshCw :class="['size-3.5', checking && 'animate-spin']" />
          检查更新
        </Button>
      </div>
      <p v-else class="text-sm text-muted-foreground">暂时无法读取版本信息。</p>
    </CardContent>
  </Card>
</template>
