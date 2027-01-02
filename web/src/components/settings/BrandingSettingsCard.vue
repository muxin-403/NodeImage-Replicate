<script setup lang="ts">
import { LoaderCircle, Save, Store } from 'lucide-vue-next'
import { reactive, ref, watch } from 'vue'
import { toast } from '@/lib/notify'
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
import { useBrandingStore } from '@/stores/branding'

const brandingStore = useBrandingStore()
const saving = ref(false)
const form = reactive({
  name: '',
  subtitle: '',
  icon: '',
  registrationEnabled: false,
})

watch(() => brandingStore.branding, (value) => {
  Object.assign(form, {
    name: value.name,
    subtitle: value.subtitle,
    icon: value.icon,
    registrationEnabled: value.registrationEnabled,
  })
}, { immediate: true })

async function save() {
  saving.value = true
  try {
    const response = await api.saveBranding(form)
    brandingStore.update({ ...form, ...response.branding })
    toast.success('站点品牌设置已更新')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Card id="branding">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <Store class="size-5 text-primary" />
        站点品牌与注册
      </CardTitle>
      <CardDescription>修改顶部品牌信息，以及是否允许访客自行注册。</CardDescription>
    </CardHeader>
    <CardContent class="space-y-5">
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-2">
          <Label for="brand-name">站点名称</Label>
          <Input id="brand-name" v-model="form.name" placeholder="Nodeimage" />
        </div>
        <div class="space-y-2">
          <Label for="brand-subtitle">副标题</Label>
          <Input id="brand-subtitle" v-model="form.subtitle" placeholder="轻量、可靠的图片上传与分享" />
        </div>
      </div>
      <div class="space-y-2">
        <Label for="brand-icon">图标 URL</Label>
        <Input id="brand-icon" v-model="form.icon" placeholder="https://... 或 data:image/..." />
      </div>
      <div class="flex items-center justify-between gap-4 rounded-xl border p-4">
        <div>
          <div class="text-sm font-semibold">允许用户注册</div>
          <div class="mt-1 text-xs text-muted-foreground">默认关闭。开启后任何人都可以创建账号并上传图片。</div>
        </div>
        <Switch v-model="form.registrationEnabled" />
      </div>
      <div class="flex justify-end">
        <Button :disabled="saving" @click="save">
          <LoaderCircle v-if="saving" class="size-4 animate-spin" />
          <Save v-else class="size-4" />
          保存品牌设置
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
