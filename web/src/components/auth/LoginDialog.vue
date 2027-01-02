<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Label from '@/components/ui/Label.vue'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const branding = useBrandingStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()
const mode = ref<'login' | 'register'>('login')
const form = reactive({ username: '', password: '' })
const submitting = ref(false)

const title = computed(() => mode.value === 'login' ? '登录 Nodeimage' : '创建账号')
const canRegister = computed(() => branding.branding.registrationEnabled)

async function submit() {
  if (!form.username.trim() || !form.password) {
    toast.error('请输入用户名和密码')
    return
  }
  submitting.value = true
  try {
    if (mode.value === 'login') {
      const result = await auth.login(form.username.trim(), form.password)
      toast.success(result.defaultCreds ? '登录成功，请尽快修改默认密码' : '登录成功')
    } else {
      await auth.register(form.username.trim(), form.password)
      toast.success('注册成功')
    }
    form.password = ''
    ui.loginOpen = false
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    if (route.name === 'home' && route.query.auth === 'login') {
      await router.replace(redirect)
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '操作失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Dialog
    :open="ui.loginOpen"
    :title="title"
    description="登录后可上传、管理图片并使用 API。"
    class="max-w-md"
    @update:open="ui.loginOpen = $event"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-2">
        <Label for="login-username">用户名</Label>
        <Input id="login-username" v-model="form.username" autocomplete="username" placeholder="请输入用户名" autofocus />
      </div>
      <div class="space-y-2">
        <Label for="login-password">密码</Label>
        <Input
          id="login-password"
          v-model="form.password"
          type="password"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          placeholder="请输入密码"
        />
      </div>
      <Button type="submit" class="w-full" :disabled="submitting">
        {{ submitting ? '处理中…' : mode === 'login' ? '登录' : '注册' }}
      </Button>
      <button
        v-if="canRegister"
        type="button"
        class="w-full text-center text-xs text-muted-foreground hover:text-foreground"
        @click="mode = mode === 'login' ? 'register' : 'login'"
      >
        {{ mode === 'login' ? '没有账号？注册' : '已有账号？返回登录' }}
      </button>
    </form>
  </Dialog>
</template>
