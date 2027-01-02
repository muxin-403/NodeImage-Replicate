<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { DialogDescription, DialogTitle } from 'reka-ui'
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Dialog from '@/components/ui/Dialog.vue'
import { toast } from '@/lib/notify'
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

const title = computed(() => mode.value === 'login' ? '账户登录' : '创建账号')
const canRegister = computed(() => branding.branding.registrationEnabled)
const redirectTarget = computed(() => ui.loginRedirect
  || (typeof route.query.redirect === 'string' ? route.query.redirect : '/'))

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
    const shouldRedirect = !!ui.loginRedirect
      || route.query.auth === 'login'
      || typeof route.query.redirect === 'string'
    const redirect = redirectTarget.value
    ui.loginOpen = false
    ui.loginRedirect = null
    if (shouldRedirect && route.name === 'home') {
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
    unstyled
    class="auth-modal-dialog"
    @update:open="ui.loginOpen = $event"
  >
    <div class="auth-content">
      <button class="auth-close" type="button" aria-label="关闭登录弹窗" @click="ui.loginOpen = false">
        <X />
      </button>
      <div class="auth-header">
        <img v-if="branding.branding.icon" class="auth-brand-logo" :src="branding.branding.icon" alt="" />
        <DialogTitle as="h3">{{ title }}</DialogTitle>
        <DialogDescription as="p">
          输入本地账号凭据后即可上传、管理图片并使用 API。
        </DialogDescription>
      </div>

      <div class="auth-steps">
        <div class="step">
          <div class="step-number">1</div>
          <div class="step-content"><p>输入用户名与密码后登录。</p></div>
        </div>
        <div class="step">
          <div class="step-number">2</div>
          <div class="step-content"><p>登录后即可上传、查看历史和使用 API。</p></div>
        </div>
      </div>

      <form class="auth-form" @submit.prevent="submit">
        <input
          v-model="form.username"
          type="text"
          placeholder="用户名"
          autocomplete="username"
          autofocus
        />
        <input
          v-model="form.password"
          type="password"
          placeholder="密码"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
        />
        <div class="auth-actions">
          <button class="auth-btn-large" type="submit" :disabled="submitting">
            {{ submitting ? '处理中…' : mode === 'login' ? '登录' : '注册账号' }}
          </button>
        </div>
        <button
          v-if="canRegister"
          class="auth-mode-switch"
          type="button"
          @click="mode = mode === 'login' ? 'register' : 'login'"
        >
          {{ mode === 'login' ? '没有账号？注册本地账号' : '已有账号？返回登录' }}
        </button>
      </form>
    </div>
  </Dialog>
</template>

<style scoped>
:global(.auth-modal-dialog) {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 1001;
  width: min(480px, calc(100% - 32px));
  max-height: min(90vh, 720px);
  overflow-y: auto;
  color: var(--color-text-primary);
  background: var(--color-card-bg);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  box-shadow: 0 24px 70px rgb(0 0 0 / 32%);
  transform: translate(-50%, -50%);
}

.auth-content {
  position: relative;
  padding: 32px;
}

.auth-close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 2;
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  padding: 0;
  color: var(--color-text-secondary);
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
}

.auth-close:hover {
  color: var(--color-text-primary);
  background: var(--color-background-hover);
}

.auth-close svg {
  width: 18px;
  height: 18px;
}

.auth-brand-logo {
  width: 48px;
  height: 48px;
  margin-bottom: 14px;
  object-fit: contain;
  border-radius: 8px;
}

.auth-mode-switch {
  display: block;
  width: 100%;
  padding: 4px;
  margin-top: 14px;
  color: var(--color-primary);
  font: inherit;
  font-size: 13px;
  text-align: center;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.auth-mode-switch:hover {
  text-decoration: underline;
}

.auth-btn-large:disabled {
  cursor: wait;
  opacity: 0.65;
}

@media (max-width: 480px) {
  .auth-content {
    padding: 26px 20px 22px;
  }

  .auth-steps {
    display: none;
  }
}
</style>
