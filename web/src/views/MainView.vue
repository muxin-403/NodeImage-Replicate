<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ApiView from '@/views/ApiView.vue'
import HistoryView from '@/views/HistoryView.vue'
import HomeView from '@/views/HomeView.vue'

const route = useRoute()
const view = computed(() => route.query.view === 'history'
  ? 'history'
  : route.query.view === 'api' ? 'api' : 'upload')
</script>

<template>
  <HomeView v-if="view === 'upload'" />
  <HistoryView v-else-if="view === 'history'" />
  <ApiView v-else />
</template>
