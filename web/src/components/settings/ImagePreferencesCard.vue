<script setup lang="ts">
import { RotateCcw, SlidersHorizontal } from 'lucide-vue-next'
import { computed } from 'vue'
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
import { toast } from '@/lib/notify'
import { usePreferencesStore } from '@/stores/preferences'

const preferences = usePreferencesStore()
const qualityLabel = computed(() => preferences.webpQuality >= 90 ? '高质量' : preferences.webpQuality >= 70 ? '平衡' : '体积优先')

function persist() {
  preferences.persist()
  toast.success('偏好已保存到当前浏览器')
}

function reset() {
  preferences.reset()
  toast.success('已恢复默认设置')
}
</script>

<template>
  <Card id="preferences">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <SlidersHorizontal class="size-5 text-primary" />
        上传偏好
      </CardTitle>
      <CardDescription>这些选项只保存在当前浏览器；图片默认在上传前完成优化。</CardDescription>
    </CardHeader>
    <CardContent class="space-y-6">
      <div class="flex items-center justify-between gap-5 rounded-xl border p-4">
        <div>
          <div class="text-sm font-semibold">压缩并转换为 WebP</div>
          <div class="mt-1 text-xs text-muted-foreground">上传前缩放到最长边 1920 并转换为 WebP；GIF、动画和收益不足的图片保持原格式。</div>
        </div>
        <Switch v-model="preferences.compressToWebp" @update:model-value="persist" />
      </div>

      <div v-if="preferences.compressToWebp" class="rounded-xl border p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Label for="webp-quality">WebP 压缩质量</Label>
          <div class="flex items-center gap-2">
            <Badge variant="secondary">{{ preferences.webpQuality }}</Badge>
            <span class="text-xs text-muted-foreground">{{ qualityLabel }}</span>
          </div>
        </div>
        <input
          id="webp-quality"
          v-model.number="preferences.webpQuality"
          type="range"
          min="10"
          max="100"
          class="mt-4 h-2 w-full cursor-pointer accent-[var(--primary)]"
          @change="persist"
        />
      </div>

      <div class="rounded-xl border p-4">
        <div class="flex items-center justify-between gap-5">
          <div>
            <div class="text-sm font-semibold">自动添加文字水印</div>
            <div class="mt-1 text-xs text-muted-foreground">水印位于图片右下角，开启时由服务端完成最终处理。</div>
          </div>
          <Switch v-model="preferences.autoWatermark" @update:model-value="persist" />
        </div>
        <div v-if="preferences.autoWatermark" class="mt-4 space-y-2">
          <Label for="watermark-content">水印内容</Label>
          <Input id="watermark-content" v-model="preferences.watermarkContent" maxlength="256" placeholder="例如：example.com" @change="persist" />
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex items-center justify-between gap-4 rounded-xl border p-4">
          <div>
            <div class="text-sm font-semibold">上传后自动复制直链</div>
            <div class="mt-1 text-xs text-muted-foreground">剪贴板会写入图片 URL。</div>
          </div>
          <Switch v-model="preferences.autoCopyLink" @update:model-value="persist" />
        </div>
        <div class="flex items-center justify-between gap-4 rounded-xl border p-4">
          <div>
            <div class="text-sm font-semibold">自动删除图片</div>
            <div class="mt-1 text-xs text-muted-foreground">按设定天数在服务端清理。</div>
          </div>
          <Switch v-model="preferences.autoDelete" @update:model-value="persist" />
        </div>
      </div>

      <div v-if="preferences.autoDelete" class="flex items-center gap-3 rounded-xl border p-4">
        <Label for="delete-days">保留天数</Label>
        <Input id="delete-days" v-model.number="preferences.deleteDays" type="number" min="1" max="365" class="w-28" @change="persist" />
        <span class="text-sm text-muted-foreground">天后自动删除</span>
      </div>

      <div class="flex justify-end">
        <Button variant="ghost" size="sm" @click="reset">
          <RotateCcw class="size-3.5" />
          恢复默认
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
