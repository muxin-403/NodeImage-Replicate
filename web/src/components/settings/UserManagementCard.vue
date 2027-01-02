<script setup lang="ts">
import { LoaderCircle, Pencil, Save, Trash2, UserPlus, Users } from 'lucide-vue-next'
import { onMounted, reactive, ref } from 'vue'
import { toast } from '@/lib/notify'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import CardContent from '@/components/ui/CardContent.vue'
import CardDescription from '@/components/ui/CardDescription.vue'
import CardHeader from '@/components/ui/CardHeader.vue'
import CardTitle from '@/components/ui/CardTitle.vue'
import Input from '@/components/ui/Input.vue'
import Label from '@/components/ui/Label.vue'
import { api } from '@/lib/api'
import type { UserRecord } from '@/lib/types'
import { formatDate } from '@/lib/utils'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const users = ref<UserRecord[]>([])
const loading = ref(true)
const saving = ref(false)
const editingId = ref<string | null>(null)
const form = reactive({ username: '', password: '' })

async function load() {
  loading.value = true
  try {
    users.value = (await api.adminUsers()).users
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '获取用户失败')
  } finally {
    loading.value = false
  }
}

function edit(user?: UserRecord) {
  editingId.value = user?.id || ''
  form.username = user?.username || ''
  form.password = ''
}

async function save() {
  if (!editingId.value || !form.username.trim()) {
    toast.error('请填写用户 ID 和用户名')
    return
  }
  saving.value = true
  try {
    await api.updateUser(editingId.value, form.username.trim(), form.password)
    toast.success('用户信息已更新')
    editingId.value = null
    await load()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '更新用户失败')
  } finally {
    saving.value = false
  }
}

async function remove(user: UserRecord) {
  if (!await ui.confirm({
    title: '删除用户',
    description: `确定删除用户“${user.username}”及其所有图片吗？此操作不可恢复。`,
    confirmText: '删除用户',
    destructive: true,
  })) return
  try {
    await api.deleteUser(user.id)
    toast.success('用户已删除')
    await load()
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '删除用户失败')
  }
}

onMounted(load)
</script>

<template>
  <Card id="users">
    <CardHeader>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle class="flex items-center gap-2">
            <Users class="size-5 text-primary" />
            用户管理
          </CardTitle>
          <CardDescription class="mt-1.5">修改普通用户凭据或删除用户及其图片。</CardDescription>
        </div>
        <Button variant="outline" size="sm" @click="edit()">
          <UserPlus class="size-3.5" />
          按 ID 新建 / 修改
        </Button>
      </div>
    </CardHeader>
    <CardContent class="space-y-4">
      <div v-if="editingId !== null" class="grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-[1fr_1fr_auto]">
        <div class="space-y-2">
          <Label for="user-id">用户 ID</Label>
          <Input id="user-id" v-model="editingId" placeholder="admin 或现有用户 ID" />
        </div>
        <div class="space-y-2">
          <Label for="user-name">用户名</Label>
          <Input id="user-name" v-model="form.username" />
        </div>
        <div class="space-y-2">
          <Label for="user-password">新密码（可空）</Label>
          <div class="flex gap-2">
            <Input id="user-password" v-model="form.password" type="password" autocomplete="new-password" />
            <Button size="icon" :disabled="saving" aria-label="保存用户" @click="save">
              <LoaderCircle v-if="saving" class="size-4 animate-spin" />
              <Save v-else class="size-4" />
            </Button>
          </div>
        </div>
      </div>

      <div v-if="loading" class="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <LoaderCircle class="size-4 animate-spin" />
        正在加载用户…
      </div>
      <div v-else class="overflow-x-auto rounded-xl border">
        <table class="w-full text-left text-sm">
          <thead class="bg-muted/45 text-xs text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-medium">用户名</th>
              <th class="px-4 py-3 font-medium">角色</th>
              <th class="px-4 py-3 font-medium">创建时间</th>
              <th class="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y">
            <tr v-for="user in users" :key="user.id">
              <td class="px-4 py-3">
                <div class="font-medium">{{ user.username }}</div>
                <div class="mt-0.5 font-mono text-[11px] text-muted-foreground">{{ user.id }}</div>
              </td>
              <td class="px-4 py-3">
                <Badge :variant="user.id === 'admin' || user.level >= 9 ? 'default' : 'secondary'">
                  {{ user.id === 'admin' || user.level >= 9 ? '管理员' : '普通用户' }}
                </Badge>
              </td>
              <td class="px-4 py-3 text-xs text-muted-foreground">{{ formatDate(user.createdAt) }}</td>
              <td class="px-4 py-3">
                <div class="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" aria-label="编辑用户" @click="edit(user)">
                    <Pencil class="size-4" />
                  </Button>
                  <Button v-if="user.id !== 'admin'" variant="ghost" size="icon" class="text-destructive" aria-label="删除用户" @click="remove(user)">
                    <Trash2 class="size-4" />
                  </Button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </CardContent>
  </Card>
</template>
