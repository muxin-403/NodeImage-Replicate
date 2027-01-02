<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { DialogDescription, DialogTitle } from 'reka-ui'
import { reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Dialog from '@/components/ui/Dialog.vue'
import { api } from '@/lib/api'
import { toast } from '@/lib/notify'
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

watch(() => ui.credentialsOpen, (open) => {
  if (!open) return
  form.oldPassword = ''
  form.username = auth.user?.username || ''
  form.password = ''
  form.confirm = ''
})

async function submit() {
  if (form.password !== form.confirm) {
    toast.error('两次输入的新密码不一致')
    return
  }
  if (!form.password) {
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
    unstyled
    class="auth-modal-dialog credentials-dialog"
    @update:open="ui.credentialsOpen = $event"
  >
    <div class="auth-content">
      <button class="auth-close" type="button" aria-label="关闭改密弹窗" @click="ui.credentialsOpen = false">
        <X />
      </button>
      <div class="auth-header">
        <DialogTitle as="h3">修改账号密码</DialogTitle>
        <DialogDescription as="p">更新后当前会话会失效，需要重新登录。</DialogDescription>
      </div>

      <form class="auth-form" @submit.prevent="submit">
        <input
          v-model="form.oldPassword"
          type="password"
          placeholder="原密码"
          autocomplete="current-password"
          required
        />
        <input
          v-model="form.username"
          type="text"
          placeholder="新的用户名"
          autocomplete="username"
          required
        />
        <input
          v-model="form.password"
          type="password"
          placeholder="新的密码"
          autocomplete="new-password"
          required
        />
        <input
          v-model="form.confirm"
          type="password"
          placeholder="再次输入新的密码"
          autocomplete="new-password"
          required
        />
        <div class="auth-actions">
          <button class="auth-btn-large" type="submit" :disabled="submitting">
            {{ submitting ? '保存中…' : '保存修改' }}
          </button>
          <button class="auth-btn-large auth-cancel" type="button" @click="ui.credentialsOpen = false">
            取消
          </button>
        </div>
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

.auth-cancel {
  color: var(--color-text-secondary) !important;
  background: transparent !important;
  border: 1px solid var(--color-border) !important;
}

.auth-btn-large:disabled {
  cursor: wait;
  opacity: 0.65;
}

@media (max-width: 480px) {
  .auth-content {
    padding: 26px 20px 22px;
  }

  .auth-actions {
    flex-direction: column;
  }
}
</style>
