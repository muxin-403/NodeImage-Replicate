<script setup lang="ts">
import {
  ChevronDown,
  FileText,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  UserRound,
  X,
} from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/lib/api'
import { toast } from '@/lib/notify'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { usePreferencesStore } from '@/stores/preferences'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const branding = useBrandingStore()
const preferences = usePreferencesStore()
const ui = useUiStore()
const mobileOpen = ref(false)
const userOpen = ref(false)
const totalImages = ref(0)

const currentView = computed(() => route.query.view === 'history'
  ? 'history'
  : route.query.view === 'api' ? 'api' : 'upload')
const isStatic = computed(() => route.name === 'about' || route.name === 'privacy')
const isInnerView = computed(() => currentView.value === 'history' || currentView.value === 'api')
const logo = computed(() => branding.branding.icon || '/nodeimage-logo.svg')
const otherStatic = computed(() => route.name === 'about'
  ? { name: 'privacy', label: '隐私协议', icon: FileText }
  : { name: 'about', label: '关于本站', icon: FileText })
const themeLabel = computed(() => preferences.theme === 'light'
  ? '主题：浅色，点击切换为深色'
  : preferences.theme === 'dark' ? '主题：深色，点击切换为跟随系统' : '主题：跟随系统，点击切换为浅色')

function closeMenus() {
  mobileOpen.value = false
  userOpen.value = false
}

function onDocumentClick(event: MouseEvent) {
  if (!(event.target as Element | null)?.closest('.user-menu-container')) userOpen.value = false
}

async function go(view: 'upload' | 'history' | 'api') {
  closeMenus()
  if (view !== 'upload' && !auth.user) {
    ui.openLogin(`/?view=${view}`)
    return
  }
  await router.push(view === 'upload' ? { name: 'home' } : { name: 'home', query: { view } })
}

async function goHome() {
  closeMenus()
  await router.push({ name: 'home' })
}

async function logout() {
  userOpen.value = false
  try {
    await auth.logout()
    await router.push({ name: 'home' })
    toast.success('已注销')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '注销失败')
  }
}

async function loadStats() {
  if (!auth.user) {
    totalImages.value = 0
    return
  }
  try {
    totalImages.value = (await api.stats()).total
  } catch {
    totalImages.value = 0
  }
}

function onStats(event: Event) {
  const total = Number((event as CustomEvent<number>).detail)
  if (Number.isFinite(total)) totalImages.value = total
}

watch(() => route.fullPath, closeMenus)
watch(() => auth.user, loadStats)

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('nodeimage:stats', onStats)
  void loadStats()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('nodeimage:stats', onStats)
})
</script>

<template>
  <nav class="navbar">
    <div class="nav-container">
      <div class="nav-left">
        <RouterLink :to="{ name: 'home' }" class="nav-title" aria-label="返回首页">
          <img :src="logo" class="header-logo" alt="" />
          <span>{{ branding.branding.name }}</span>
        </RouterLink>
        <span class="nav-subtitle">{{ branding.branding.subtitle }}</span>
      </div>

      <div class="nav-right">
        <div class="nav-toggle-container desktop-nav">
          <template v-if="isStatic">
            <button class="tailwind-btn" type="button" @click="goHome">返回首页</button>
            <RouterLink :to="{ name: otherStatic.name }" class="tailwind-btn">
              <component :is="otherStatic.icon" class="header-icon" />
              {{ otherStatic.label }}
            </RouterLink>
          </template>
          <template v-else>
            <button v-if="isInnerView" class="tailwind-btn" type="button" @click="go('upload')">
              返回
            </button>
            <template v-else>
              <button id="apiBtn" class="tailwind-btn" type="button" @click="go('api')">
                <KeyRound class="header-icon" />
                API
              </button>
              <button id="historyBtn" class="tailwind-btn" type="button" @click="go('history')">
                <History class="header-icon" />
                历史
                <span v-if="totalImages > 0" id="totalImages">{{ totalImages }}</span>
              </button>
            </template>
          </template>
          <RouterLink v-if="auth.isAdmin && !isStatic" :to="{ name: 'admin' }" class="admin-panel-btn">
            <ShieldCheck class="header-icon" />
            管理
          </RouterLink>
        </div>

        <div v-if="auth.user" class="user-auth-section">
          <div class="user-menu-container" :class="{ open: userOpen }">
            <button
              class="tailwind-btn user-menu-trigger"
              type="button"
              :aria-expanded="userOpen"
              @click.stop="userOpen = !userOpen"
            >
              <UserRound class="header-icon" />
              <span class="user-name">{{ auth.user.username }}</span>
              <ChevronDown class="header-chevron" :class="{ rotated: userOpen }" />
            </button>
            <div v-if="userOpen" class="user-menu" @click.stop>
              <div class="user-menu-summary">
                <strong>{{ auth.user.username }}</strong>
                <span v-if="auth.user.dailyUploadLimit">
                  今日 {{ auth.user.dailyUploads || 0 }} / {{ auth.user.dailyUploadLimit }}
                </span>
              </div>
              <button class="tailwind-btn user-menu-item" type="button" @click="ui.credentialsOpen = true; userOpen = false">
                <Settings class="header-icon" />
                修改账号密码
              </button>
              <RouterLink v-if="auth.isAdmin" :to="{ name: 'admin' }" class="tailwind-btn user-menu-item" @click="userOpen = false">
                <LayoutDashboard class="header-icon" />
                管理面板
              </RouterLink>
              <button class="tailwind-btn user-menu-item logout-btn" type="button" @click="logout">
                <LogOut class="header-icon" />
                注销
              </button>
            </div>
          </div>
        </div>
        <button v-else class="auth-btn" type="button" @click="ui.openLogin()">登录</button>

        <button
          id="themeToggleBtn"
          class="tailwind-btn"
          type="button"
          :title="themeLabel"
          :aria-label="themeLabel"
          @click="preferences.cycleTheme()"
        >
          <Sun v-if="preferences.theme === 'light'" class="theme-icon" />
          <Moon v-else-if="preferences.theme === 'dark'" class="theme-icon" />
          <Monitor v-else class="theme-icon" />
        </button>

        <button
          class="tailwind-btn mobile-nav-toggle"
          type="button"
          :aria-label="mobileOpen ? '关闭导航' : '打开导航'"
          :aria-expanded="mobileOpen"
          @click="mobileOpen = !mobileOpen"
        >
          <X v-if="mobileOpen" class="header-icon" />
          <Menu v-else class="header-icon" />
        </button>
      </div>
    </div>

    <div v-if="mobileOpen" class="mobile-nav-panel">
      <template v-if="isStatic">
        <button class="tailwind-btn mobile-nav-item" type="button" @click="goHome">返回首页</button>
        <RouterLink :to="{ name: otherStatic.name }" class="tailwind-btn mobile-nav-item">
          <component :is="otherStatic.icon" class="header-icon" />
          {{ otherStatic.label }}
        </RouterLink>
      </template>
      <template v-else>
        <button v-if="isInnerView" class="tailwind-btn mobile-nav-item" type="button" @click="go('upload')">返回</button>
        <template v-else>
          <button class="tailwind-btn mobile-nav-item" type="button" @click="go('api')">
            <KeyRound class="header-icon" />
            API
          </button>
          <button class="tailwind-btn mobile-nav-item" type="button" @click="go('history')">
            <History class="header-icon" />
            历史
          </button>
        </template>
        <RouterLink v-if="auth.isAdmin" :to="{ name: 'admin' }" class="tailwind-btn mobile-nav-item" @click="closeMenus">
          <ShieldCheck class="header-icon" />
          管理面板
        </RouterLink>
      </template>
    </div>
  </nav>
</template>

<style scoped>
.header-logo {
  width: 1.5em;
  height: 1.5em;
  object-fit: contain;
  vertical-align: middle;
}

.nav-title {
  text-decoration: none;
}

.header-icon,
.header-chevron {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
}

.header-chevron {
  transition: transform 0.2s ease;
}

.header-chevron.rotated {
  transform: rotate(180deg);
}

.user-menu-trigger {
  gap: 6px;
}

.user-menu-summary {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  color: var(--color-text-secondary);
  font-size: 12px;
}

.user-menu-summary strong {
  color: var(--color-text-primary);
  font-size: 14px;
}

.user-menu-item {
  text-decoration: none;
}

.user-menu-item.logout-btn {
  color: #fff;
  background: #ff6565;
}

.mobile-nav-toggle,
.mobile-nav-panel {
  display: none;
}

@media (max-width: 820px) {
  .desktop-nav {
    display: none;
  }

  .mobile-nav-toggle {
    display: inline-flex;
  }

  .user-name {
    display: none;
  }

  .mobile-nav-panel {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
    padding: 8px 12px;
    border-top: 1px solid var(--color-border);
    background: var(--color-card-bg);
  }

  .mobile-nav-item {
    text-decoration: none;
  }
}

@media (max-width: 480px) {
  .nav-container {
    gap: 6px;
  }

  .nav-title {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .nav-left {
    min-width: 0;
    gap: 8px;
  }

  .nav-right {
    gap: 2px;
  }

  .auth-btn {
    padding: 6px 10px !important;
  }
}
</style>
