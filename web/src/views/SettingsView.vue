<script setup lang="ts">
import { Database, HardDrive, Settings2, ShieldCheck, SlidersHorizontal, Store, Users, CloudUpload } from 'lucide-vue-next'
import { computed } from 'vue'
import ImagePreferencesCard from '@/components/settings/ImagePreferencesCard.vue'
import StorageSettingsCard from '@/components/settings/StorageSettingsCard.vue'
import BrandingSettingsCard from '@/components/settings/BrandingSettingsCard.vue'
import BackupSettingsCard from '@/components/settings/BackupSettingsCard.vue'
import UserManagementCard from '@/components/settings/UserManagementCard.vue'
import VersionCard from '@/components/settings/VersionCard.vue'
import Badge from '@/components/ui/Badge.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const sections = computed(() => [
  { id: 'preferences', label: '上传偏好', icon: SlidersHorizontal, visible: true },
  { id: 'storage', label: '图片存储', icon: Database, visible: auth.isAdmin },
  { id: 'branding', label: '品牌与注册', icon: Store, visible: auth.isAdmin },
  { id: 'users', label: '用户管理', icon: Users, visible: auth.isAdmin },
  { id: 'backup', label: '备份恢复', icon: CloudUpload, visible: auth.isAdmin },
  { id: 'version', label: '版本信息', icon: ShieldCheck, visible: auth.isAdmin },
].filter((entry) => entry.visible))
</script>

<template>
  <div class="page-shell">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="mb-2 flex items-center gap-2">
          <Settings2 class="size-5 text-primary" />
          <span class="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Settings</span>
        </div>
        <h1 class="text-3xl font-bold tracking-tight">设置中心</h1>
        <p class="mt-1 text-sm text-muted-foreground">管理上传偏好、存储后端、站点品牌和备份。</p>
      </div>
      <Badge variant="secondary">
        {{ auth.isAdmin ? '管理员视图' : '个人设置' }}
      </Badge>
    </div>

    <div class="mt-7 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside class="lg:sticky lg:top-24 lg:self-start">
        <nav class="flex gap-1 overflow-x-auto rounded-xl border bg-card/65 p-2 shadow-sm lg:flex-col" aria-label="设置导航">
          <a
            v-for="section in sections"
            :key="section.id"
            :href="`#${section.id}`"
            class="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <component :is="section.icon" class="size-4" />
            {{ section.label }}
          </a>
        </nav>
        <div class="mt-4 hidden rounded-xl border bg-muted/20 p-4 lg:block">
          <div class="flex items-center gap-2 text-xs font-semibold">
            <HardDrive class="size-3.5 text-primary" />
            存储提示
          </div>
          <p class="mt-2 text-xs leading-5 text-muted-foreground">
            WebDAV 地址和密码只保存在服务端。切换存储不会改变公开图片 URL。
          </p>
        </div>
      </aside>

      <div class="min-w-0 space-y-6">
        <ImagePreferencesCard />
        <StorageSettingsCard v-if="auth.isAdmin" />
        <BrandingSettingsCard v-if="auth.isAdmin" />
        <UserManagementCard v-if="auth.isAdmin" />
        <BackupSettingsCard v-if="auth.isAdmin" />
        <VersionCard v-if="auth.isAdmin" />
      </div>
    </div>
  </div>
</template>
