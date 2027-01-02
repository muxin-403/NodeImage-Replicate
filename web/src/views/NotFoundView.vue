<script setup lang="ts">
import { ArrowLeft, FileQuestion } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
</script>

<template>
  <div class="page-shell grid min-h-[60vh] place-items-center text-center">
    <div>
      <FileQuestion class="mx-auto size-16 text-muted-foreground/55" />
      <div class="mt-4 text-5xl font-black">404</div>
      <h1 class="mt-2 text-xl font-semibold">页面不存在</h1>
      <p class="mt-2 text-sm text-muted-foreground">地址可能已更改，或者页面已被删除。</p>
      <RouterLink to="/" class="mt-6 inline-flex">
        <Button><ArrowLeft class="size-4" />返回首页</Button>
      </RouterLink>
    </div>
  </div>
</template>
