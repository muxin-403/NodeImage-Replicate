<script setup lang="ts">
import { ExternalLink, Sparkles, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppHeader from '@/components/layout/AppHeader.vue'
import NiNotifications from '@/components/layout/NiNotifications.vue'
import SiteFooter from '@/components/layout/SiteFooter.vue'
import LoginDialog from '@/components/auth/LoginDialog.vue'
import CredentialsDialog from '@/components/auth/CredentialsDialog.vue'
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

const isAdminRoute = computed(() => route.meta.layout === 'admin')
const showUpdate = computed(() =>
  !!version.value?.available
  && !version.value.ignored
  && !noticeDismissed.value
  && auth.user
  && !isAdminRoute.value,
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
  <div class="app-shell">
    <template v-if="!isAdminRoute">
      <AppHeader />

      <div class="container">
        <aside v-if="showUpdate && version" class="update-notice" role="status" aria-live="polite">
          <Sparkles class="update-notice-icon" />
          <span>发现新版本 <strong>{{ version.latest?.tag }}</strong></span>
          <a
            v-if="version.latest?.url"
            :href="version.latest.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            查看更新
            <ExternalLink />
          </a>
          <button class="tailwind-btn" type="button" @click="noticeDismissed = true">
            <X />
            关闭
          </button>
        </aside>

        <main class="main" id="mainView">
          <RouterView />
        </main>
      </div>

      <SiteFooter />
    </template>

    <RouterView v-else />

    <LoginDialog />
    <CredentialsDialog />
    <ConfirmDialog />
    <NiNotifications />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.update-notice {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 12px 0;
  padding: 11px 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-card-bg);
  box-shadow: 0 2px 8px var(--color-shadow-sm);
  color: var(--color-text-primary);
}

.update-notice > span {
  flex: 1 1 240px;
}

.update-notice a {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--color-primary);
  text-decoration: none;
}

.update-notice a:hover {
  text-decoration: underline;
}

.update-notice-icon,
.update-notice a svg,
.update-notice button svg {
  width: 15px;
  height: 15px;
}

@media (max-width: 600px) {
  .update-notice {
    align-items: flex-start;
  }
}
</style>
