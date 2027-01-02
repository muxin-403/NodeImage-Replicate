<script setup lang="ts">
import { ExternalLink, Sparkles, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { Toaster } from 'vue-sonner'
import AppHeader from '@/components/layout/AppHeader.vue'
import LoginDialog from '@/components/auth/LoginDialog.vue'
import CredentialsDialog from '@/components/auth/CredentialsDialog.vue'
import Button from '@/components/ui/Button.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { api } from '@/lib/api'
import type { VersionInfo } from '@/lib/types'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { usePreferencesStore } from '@/stores/preferences'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const branding = useBrandingStore()
const preferences = usePreferencesStore()
const ui = useUiStore()
const route = useRoute()
const version = ref<VersionInfo | null>(null)
const noticeDismissed = ref(false)
let media: MediaQueryList | null = null

const showUpdate = computed(() =>
  !!version.value?.available
  && !version.value.ignored
  && !noticeDismissed.value
  && auth.user,
)

function onAuthExpired() {
  auth.user = null
  ui.openLogin()
}

function onSystemTheme() {
  if (preferences.theme === 'system') preferences.applyTheme()
}

async function loadUpdate() {
  if (!auth.user) {
    version.value = null
    return
  }
  try {
    version.value = await api.version()
  } catch {
    version.value = null
  }
}

watch(() => auth.user, async (user) => {
  if (user) await loadUpdate()
})

watch(() => route.query.auth, (value) => {
  if (value === 'login') ui.openLogin()
}, { immediate: true })

onMounted(async () => {
  preferences.applyTheme()
  media = window.matchMedia('(prefers-color-scheme: dark)')
  media.addEventListener('change', onSystemTheme)
  window.addEventListener('nodeimage:auth-expired', onAuthExpired)
  await Promise.all([auth.ensure(), branding.load()])
  await loadUpdate()
})

onBeforeUnmount(() => {
  media?.removeEventListener('change', onSystemTheme)
  window.removeEventListener('nodeimage:auth-expired', onAuthExpired)
})
</script>

<template>
  <div class="min-h-screen">
    <AppHeader />

    <div v-if="showUpdate && version" class="mx-auto mt-4 max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/8 px-4 py-3 text-sm">
        <Sparkles class="size-4 text-primary" />
        <span class="font-medium">发现新版本 {{ version.latest?.tag }}</span>
        <a
          v-if="version.latest?.url"
          :href="version.latest.url"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 text-primary hover:underline"
        >
          查看更新
          <ExternalLink class="size-3" />
        </a>
        <Button variant="ghost" size="icon" class="ml-auto size-7" aria-label="关闭更新提示" @click="noticeDismissed = true">
          <X class="size-4" />
        </Button>
      </div>
    </div>

    <main>
      <RouterView v-slot="{ Component }">
        <component :is="Component" />
      </RouterView>
    </main>

    <LoginDialog />
    <CredentialsDialog />
    <ConfirmDialog />
    <Toaster rich-colors position="top-right" />
  </div>
</template>
