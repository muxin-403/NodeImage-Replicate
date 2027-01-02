<script setup lang="ts">
import {
  ArrowUpRight,
  CloudUpload,
  Database,
  ExternalLink,
  HardDrive,
  Images,
  KeyRound,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from '@/lib/notify'
import ThemeToggle from '@/components/layout/ThemeToggle.vue'
import BackupSettingsCard from '@/components/settings/BackupSettingsCard.vue'
import BrandingSettingsCard from '@/components/settings/BrandingSettingsCard.vue'
import StorageSettingsCard from '@/components/settings/StorageSettingsCard.vue'
import UserManagementCard from '@/components/settings/UserManagementCard.vue'
import VersionCard from '@/components/settings/VersionCard.vue'
import { api } from '@/lib/api'
import type { ImageItem, Stats, StorageConfig, UserRecord } from '@/lib/types'
import { formatBytes, formatDate } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'
import { useUiStore } from '@/stores/ui'

type AdminSection = 'overview' | 'users' | 'storage' | 'branding' | 'backup' | 'version'

const auth = useAuthStore()
const brandingStore = useBrandingStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const sections: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: '概览统计', icon: LayoutDashboard },
  { id: 'users', label: '用户管理', icon: Users },
  { id: 'storage', label: '图片存储', icon: Database },
  { id: 'branding', label: '品牌与注册', icon: Store },
  { id: 'backup', label: '备份恢复', icon: CloudUpload },
  { id: 'version', label: '版本信息', icon: ShieldCheck },
]

const activeSection = ref<AdminSection>('overview')
const loadingOverview = ref(false)
const overviewErrors = ref<string[]>([])
const stats = ref<Stats | null>(null)
const users = ref<UserRecord[]>([])
const storage = ref<StorageConfig | null>(null)
const recentImages = ref<ImageItem[]>([])

const logo = computed(() => brandingStore.branding.icon || '/nodeimage-logo.svg')
const displayName = computed(() => brandingStore.branding.name || 'Nodeimage')
const totalStorage = computed(() => formatBytes(stats.value?.totalSize) || '0 B')
const averageSize = computed(() => {
  if (!stats.value?.total || !stats.value.totalSize) return '0 B'
  return formatBytes(Math.round(stats.value.totalSize / stats.value.total)) || '0 B'
})
const storageName = computed(() => storage.value?.active === 'webdav' ? 'WebDAV' : '本地存储')
const activeSectionLabel = computed(() => sections.find(section => section.id === activeSection.value)?.label || '概览统计')

function sectionFromHash(hash: string): AdminSection {
  const value = hash.replace(/^#/, '')
  return sections.some(section => section.id === value) ? value as AdminSection : 'overview'
}

function selectSection(section: AdminSection) {
  activeSection.value = section
  void router.replace({ hash: `#${section}` })
  if (section === 'overview') void loadOverview()
}

async function loadOverview() {
  loadingOverview.value = true
  overviewErrors.value = []

  const [statsResult, usersResult, storageResult, imagesResult] = await Promise.allSettled([
    api.stats(),
    api.adminUsers(),
    api.storageConfig(),
    api.images(1, 8),
  ])

  if (statsResult.status === 'fulfilled') stats.value = statsResult.value
  else overviewErrors.value.push('全站图片统计')

  if (usersResult.status === 'fulfilled') users.value = usersResult.value.users
  else overviewErrors.value.push('用户统计')

  if (storageResult.status === 'fulfilled') storage.value = storageResult.value
  else overviewErrors.value.push('存储状态')

  if (imagesResult.status === 'fulfilled') recentImages.value = imagesResult.value.items
  else overviewErrors.value.push('最近上传')

  loadingOverview.value = false
}

async function logout() {
  try {
    await auth.logout()
    await router.replace('/')
    toast.success('已退出登录')
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '退出失败')
  }
}

watch(() => route.hash, (hash) => {
  activeSection.value = sectionFromHash(hash)
})

onMounted(() => {
  activeSection.value = sectionFromHash(route.hash)
  void loadOverview()
})
</script>

<template>
  <div class="admin-body ni-admin">
    <nav class="admin-navbar" aria-label="管理面板导航">
      <div class="nav-container">
        <div class="nav-left">
          <RouterLink to="/" class="admin-brand" aria-label="返回站点首页">
            <img :src="logo" alt="" />
            <span class="admin-brand-copy">
              <span class="nav-title">管理员面板</span>
              <span class="nav-subtitle">{{ displayName }} · 系统统计与管理</span>
            </span>
          </RouterLink>
        </div>

        <div class="nav-right">
          <RouterLink to="/" class="admin-icon-btn" title="返回主页" aria-label="返回主页">
            <ExternalLink />
          </RouterLink>
          <ThemeToggle class="admin-theme-toggle" />

          <details v-if="auth.user" class="admin-user-menu">
            <summary>
              <span class="admin-avatar">{{ auth.user.username.slice(0, 1).toUpperCase() }}</span>
              <span class="admin-username">{{ auth.user.username }}</span>
            </summary>
            <div class="admin-menu-panel">
              <div class="admin-menu-caption">
                <strong>{{ auth.user.username }}</strong>
                <span>管理员</span>
              </div>
              <button type="button" @click="ui.credentialsOpen = true">
                <KeyRound />
                修改账号密码
              </button>
              <button type="button" class="logout" @click="logout">
                <LogOut />
                退出登录
              </button>
            </div>
          </details>
        </div>
      </div>
    </nav>

    <div class="admin-container">
      <aside class="admin-sidebar">
        <div class="sidebar-caption">管理菜单</div>
        <nav class="sidebar-nav" aria-label="管理功能">
          <button
            v-for="section in sections"
            :key="section.id"
            type="button"
            class="nav-item"
            :class="{ active: activeSection === section.id }"
            :aria-current="activeSection === section.id ? 'page' : undefined"
            @click="selectSection(section.id)"
          >
            <component :is="section.icon" />
            <span>{{ section.label }}</span>
          </button>
        </nav>
        <RouterLink to="/" class="sidebar-return">
          <ArrowUpRight />
          返回图床主页
        </RouterLink>
      </aside>

      <main class="admin-main">
        <section v-if="activeSection === 'overview'" id="overview" class="admin-section active">
          <div class="section-header">
            <div>
              <span class="section-kicker">ADMIN OVERVIEW</span>
              <h2>
                <LayoutDashboard />
                概览统计
              </h2>
            </div>
            <button class="refresh-btn" type="button" :disabled="loadingOverview" @click="loadOverview">
              <RefreshCw :class="{ spinning: loadingOverview }" />
              {{ loadingOverview ? '刷新中' : '刷新数据' }}
            </button>
          </div>

          <div v-if="overviewErrors.length" class="admin-alert" role="status">
            <Server />
            <span>部分数据暂时无法读取：{{ overviewErrors.join('、') }}。其他管理功能不受影响。</span>
          </div>

          <div class="stats-grid">
            <article class="stat-card">
              <div class="stat-icon"><Images /></div>
              <div class="stat-content">
                <h3>{{ stats?.total ?? '—' }}</h3>
                <p>全站图片总数</p>
                <span class="stat-change">今日 +{{ stats?.today ?? 0 }}</span>
              </div>
            </article>

            <article class="stat-card">
              <div class="stat-icon"><Users /></div>
              <div class="stat-content">
                <h3>{{ users.length || '—' }}</h3>
                <p>注册用户总数</p>
                <span class="stat-change">本地账号体系</span>
              </div>
            </article>

            <article class="stat-card">
              <div class="stat-icon"><HardDrive /></div>
              <div class="stat-content">
                <h3>{{ totalStorage }}</h3>
                <p>存储使用量</p>
                <span class="stat-change">平均 {{ averageSize }}</span>
              </div>
            </article>

            <article class="stat-card">
              <div class="stat-icon"><Database /></div>
              <div class="stat-content">
                <h3>{{ storageName }}</h3>
                <p>当前图片存储</p>
                <span class="stat-change">{{ storage?.remoteImages ?? 0 }} 张远程图片</span>
              </div>
            </article>
          </div>

          <div class="overview-grid">
            <article class="info-card">
              <h3><Server /> 运行概况</h3>
              <div class="info-content">
                <p><span>站点名称</span><strong>{{ displayName }}</strong></p>
                <p><span>存储后端</span><strong>{{ storageName }}</strong></p>
                <p><span>图片代理</span><strong>/uploads/</strong></p>
                <p><span>账号权限</span><strong>管理员</strong></p>
              </div>
            </article>

            <article class="info-card">
              <h3><KeyRound /> 当前账号</h3>
              <div class="info-content">
                <p><span>用户名</span><strong>{{ auth.user?.username }}</strong></p>
                <p><span>用户 ID</span><strong class="mono">{{ auth.user?.id }}</strong></p>
                <p>
                  <span>今日上传</span>
                  <strong>
                    {{ auth.user?.dailyUploads ?? 0 }}
                    <template v-if="auth.user?.dailyUploadLimit"> / {{ auth.user.dailyUploadLimit }}</template>
                  </strong>
                </p>
                <p><span>管理范围</span><strong>图床设置与用户</strong></p>
              </div>
            </article>
          </div>

          <div class="recent-card">
            <div class="recent-heading">
              <div>
                <h3><Images /> 我的最近上传</h3>
                <p>仅展示当前管理员账号的图片，不代表全站上传记录。</p>
              </div>
              <RouterLink to="/history">
                查看全部
                <ArrowUpRight />
              </RouterLink>
            </div>

            <div v-if="loadingOverview && !recentImages.length" class="recent-empty">
              <LoaderCircle class="spinning" />
              正在读取最近上传…
            </div>
            <div v-else-if="!recentImages.length" class="recent-empty">
              <Images />
              当前账号还没有上传图片
            </div>
            <div v-else class="recent-grid">
              <a
                v-for="image in recentImages"
                :key="image.id"
                :href="image.url"
                target="_blank"
                rel="noopener noreferrer"
                class="recent-item"
                :title="image.filename"
              >
                <img :src="image.thumbUrl" :alt="image.filename" loading="lazy" />
                <span>{{ image.filename }}</span>
                <small>{{ formatBytes(image.size) || '0 B' }} · {{ formatDate(image.createdAt) }}</small>
              </a>
            </div>
          </div>
        </section>

        <section v-else class="admin-section active">
          <div class="section-header">
            <div>
              <span class="section-kicker">ADMIN SETTINGS</span>
              <h2>
                <component :is="sections.find(section => section.id === activeSection)?.icon" />
                {{ activeSectionLabel }}
              </h2>
            </div>
            <button class="section-back" type="button" @click="selectSection('overview')">
              <LayoutDashboard />
              返回概览
            </button>
          </div>

          <div class="settings-shell">
            <UserManagementCard v-if="activeSection === 'users'" />
            <StorageSettingsCard v-else-if="activeSection === 'storage'" />
            <BrandingSettingsCard v-else-if="activeSection === 'branding'" />
            <BackupSettingsCard v-else-if="activeSection === 'backup'" />
            <VersionCard v-else-if="activeSection === 'version'" />
          </div>
        </section>
      </main>
    </div>
  </div>
</template>

<style src="../assets/admin-original.css"></style>
