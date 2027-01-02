<script setup lang="ts">
import { Monitor, Moon, Sun } from 'lucide-vue-next'
import { computed } from 'vue'
import Button from '@/components/ui/Button.vue'
import { usePreferencesStore } from '@/stores/preferences'

const preferences = usePreferencesStore()
const label = computed(() => preferences.theme === 'light'
  ? '切换为深色模式'
  : preferences.theme === 'dark' ? '切换为跟随系统' : '切换为浅色模式')
</script>

<template>
  <Button variant="ghost" size="icon" :title="label" :aria-label="label" @click="preferences.cycleTheme()">
    <Sun v-if="preferences.theme === 'light'" class="size-4" />
    <Moon v-else-if="preferences.theme === 'dark'" class="size-4" />
    <Monitor v-else class="size-4" />
  </Button>
</template>
