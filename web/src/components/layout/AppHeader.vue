<script setup lang="ts">
import {
  ChevronDown,
  History,
  Image,
  KeyRound,
  LogOut,
  Menu,
  Settings,
  UserRound,
} from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import ThemeToggle from '@/components/layout/ThemeToggle.vue'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const brandingStore = useBrandingStore()
const ui = useUiStore()
const mobileOpen = ref(false)

const nav = computed(() => [
  { name: 'home', label: '上传', icon: Image },
  { name: 'history', label: '历史', icon: History, auth: true },
  { name: 'api', label: 'API', icon: KeyRound, auth: true },
  { name: 'settings', label: '设置', icon: Settings, auth: true },
].filter((item) => !item.auth || auth.user))

const logo = computed(() => brandingStore.branding.icon || '/nodeimage-logo.svg')

watch(() => route.fullPath, () => {
  mobileOpen.value = false
})

async function logout() {
  try {
    await auth.logout()
    await router.push({ name: 'home' })
    toast.success('已注销')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '注销失败')
  }
}

function navClass(name: string) {
  return cn(
    'inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
    route.name === name && 'bg-accent text-foreground shadow-sm',
  )
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-border/70 bg-background/75 backdrop-blur-xl">
    <div class="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
      <RouterLink to="/" class="flex min-w-0 items-center gap-3" aria-label="返回首页">
        <img :src="logo" class="size-9 rounded-xl object-contain shadow-sm" alt="" />
        <div class="hidden min-w-0 sm:block">
          <div class="truncate text-sm font-semibold tracking-tight">{{ brandingStore.branding.name }}</div>
          <div class="max-w-64 truncate text-xs text-muted-foreground">{{ brandingStore.branding.subtitle }}</div>
        </div>
      </RouterLink>

      <nav class="ml-auto hidden items-center gap-1 md:flex" aria-label="主导航">
        <RouterLink v-for="item in nav" :key="item.name" :to="{ name: item.name }" :class="navClass(item.name)">
          <component :is="item.icon" class="size-4" />
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="ml-auto flex items-center gap-1 md:ml-2">
        <ThemeToggle />

        <details v-if="auth.user" class="group relative">
          <summary class="flex h-9 list-none items-center gap-2 rounded-md px-2 text-sm font-medium transition-colors hover:bg-accent [&::-webkit-details-marker]:hidden">
            <span class="grid size-7 place-items-center rounded-full bg-primary/12 text-primary">
              <UserRound class="size-4" />
            </span>
            <span class="hidden max-w-28 truncate sm:block">{{ auth.user.username }}</span>
            <ChevronDown class="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div class="absolute right-0 top-11 w-52 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-xl">
            <div class="px-2.5 py-2">
              <div class="flex items-center gap-2 text-sm font-medium">
                {{ auth.user.username }}
                <Badge v-if="auth.isAdmin" variant="secondary">管理员</Badge>
              </div>
              <div v-if="auth.user.dailyUploadLimit" class="mt-1 text-xs text-muted-foreground">
                今日 {{ auth.user.dailyUploads || 0 }} / {{ auth.user.dailyUploadLimit }}
              </div>
            </div>
            <button class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" @click="ui.credentialsOpen = true">
              <KeyRound class="size-4" />
              修改账号密码
            </button>
            <button class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-destructive hover:bg-destructive/10" @click="logout">
              <LogOut class="size-4" />
              注销
            </button>
          </div>
        </details>

        <Button v-else size="sm" @click="ui.openLogin()">登录</Button>

        <Button variant="ghost" size="icon" class="md:hidden" aria-label="打开导航" @click="mobileOpen = !mobileOpen">
          <Menu class="size-5" />
        </Button>
      </div>
    </div>

    <nav v-if="mobileOpen" class="border-t bg-background px-4 py-2 md:hidden" aria-label="移动端导航">
      <RouterLink v-for="item in nav" :key="item.name" :to="{ name: item.name }" :class="[navClass(item.name), 'w-full justify-start']">
        <component :is="item.icon" class="size-4" />
        {{ item.label }}
      </RouterLink>
    </nav>
  </header>
</template>
