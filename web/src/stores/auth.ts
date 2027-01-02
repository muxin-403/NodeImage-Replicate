import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import type { User, UserStatusResponse } from '@/lib/types'

function toUser(data: UserStatusResponse): User | null {
  if (!data.authenticated || !data.id || !data.username) return null
  return {
    id: data.id,
    username: data.username,
    level: data.level ?? 1,
    dailyUploads: data.dailyUploads,
    dailyUploadLimit: data.dailyUploadLimit,
    apiKey: data.apiKey,
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const ready = ref(false)
  const loading = ref(false)
  const isAdmin = computed(() => !!user.value && (user.value.id === 'admin' || user.value.level >= 9))

  async function refresh() {
    try {
      user.value = toUser(await api.userStatus())
    } catch {
      user.value = null
    } finally {
      ready.value = true
    }
    return user.value
  }

  async function ensure() {
    if (!ready.value) await refresh()
    return user.value
  }

  async function login(username: string, password: string) {
    loading.value = true
    try {
      const response = await api.login(username, password)
      await refresh()
      return response
    } finally {
      loading.value = false
    }
  }

  async function register(username: string, password: string) {
    loading.value = true
    try {
      const response = await api.register(username, password)
      await refresh()
      return response
    } finally {
      loading.value = false
    }
  }

  async function logout() {
    await api.logout()
    user.value = null
  }

  return { user, ready, loading, isAdmin, refresh, ensure, login, register, logout }
})
