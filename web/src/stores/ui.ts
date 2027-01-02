import { ref } from 'vue'
import { defineStore } from 'pinia'

type ConfirmOptions = {
  title: string
  description: string
  confirmText?: string
  cancelText?: string
  destructive?: boolean
}

export const useUiStore = defineStore('ui', () => {
  const loginOpen = ref(false)
  const loginRedirect = ref<string | null>(null)
  const credentialsOpen = ref(false)
  const confirmState = ref({
    open: false,
    title: '',
    description: '',
    confirmText: '确认',
    cancelText: '取消',
    destructive: false,
  })
  let confirmResolver: ((value: boolean) => void) | null = null

  function openLogin(redirect: string | null = null) {
    loginRedirect.value = redirect
    loginOpen.value = true
  }

  function confirm(options: ConfirmOptions) {
    confirmResolver?.(false)
    confirmState.value = {
      open: true,
      confirmText: '确认',
      cancelText: '取消',
      destructive: false,
      ...options,
    }
    return new Promise<boolean>((resolve) => {
      confirmResolver = resolve
    })
  }

  function resolveConfirm(value: boolean) {
    const resolve = confirmResolver
    confirmResolver = null
    confirmState.value.open = false
    resolve?.(value)
  }

  return {
    loginOpen,
    loginRedirect,
    credentialsOpen,
    confirmState,
    openLogin,
    confirm,
    resolveConfirm,
  }
})
