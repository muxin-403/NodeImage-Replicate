<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Label from '@/components/ui/Label.vue'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()
const submitting = ref(false)
const form = reactive({
  oldPassword: '',
  username: auth.user?.username || '',
  password: '',
  confirm: '',
})

async function submit() {
  if (form.password !== form.confirm) {
    toast.error('两次输入的新密码不一致')
    return
  }
  if (form.password.length < 1) {
    toast.error('请输入新密码')
    return
  }
  submitting.value = true
  try {
    await api.updateCredentials(form.oldPassword, form.username.trim(), form.password)
    toast.success('账号密码已更新，请重新登录')
    auth.user = null
    ui.credentialsOpen = false
    await router.push({ name: 'home' })
    ui.openLogin()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '更新失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Dialog
    :open="ui.credentialsOpen"
    title="修改账号密码"
    description="修改后当前会话会失效，需要重新登录。"
    @update:open="ui.credentialsOpen = $event"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-2">
        <Label for="cred-old">原密码</Label>
        <Input id="cred-old" v-model="form.oldPassword" type="password" autocomplete="current-password" />
      </div>
      <div class="space-y-2">
        <Label for="cred-username">新用户名</Label>
        <Input id="cred-username" v-model="form.username" autocomplete="username" />
      </div>
      <div class="space-y-2">
        <Label for="cred-password">新密码</Label>
        <Input id="cred-password" v-model="form.password" type="password" autocomplete="new-password" />
      </div>
      <div class="space-y-2">
        <Label for="cred-confirm">确认新密码</Label>
        <Input id="cred-confirm" v-model="form.confirm" type="password" autocomplete="new-password" />
      </div>
      <Button type="submit" class="w-full" :disabled="submitting">
        {{ submitting ? '保存中…' : '保存修改' }}
      </Button>
    </form>
  </Dialog>
</template>
