<script setup lang="ts">
import { ArrowLeft, FileQuestion } from 'lucide-vue-next'
</script>

<template>
  <section class="not-found-page">
    <div class="not-found-card">
      <div class="not-found-code">404</div>
      <FileQuestion class="not-found-icon" aria-hidden="true" />
      <h1>页面不存在</h1>
      <p>地址可能已更改，或者页面已被删除。</p>
      <RouterLink class="tailwind-btn not-found-action" to="/">
        <ArrowLeft />
        返回首页
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.not-found-page {
  display: grid;
  flex: 1;
  min-height: 420px;
  padding: 24px;
  place-items: center;
}

.not-found-card {
  width: min(520px, 100%);
  padding: 42px 28px;
  color: var(--color-text-primary);
  text-align: center;
  background: var(--color-card-bg);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  box-shadow: 0 8px 24px var(--color-shadow);
}

.not-found-code {
  color: var(--color-primary);
  font-size: 4rem;
  font-weight: 800;
  line-height: 1;
}

.not-found-icon {
  width: 42px;
  height: 42px;
  margin: 14px auto 0;
  color: var(--color-text-tertiary);
}

.not-found-card h1 {
  margin: 12px 0 6px;
  font-size: 1.35rem;
}

.not-found-card p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 0.92rem;
}

.not-found-action {
  gap: 6px;
  margin: 22px auto 0;
  color: #fff;
  text-decoration: none;
  background: var(--color-primary);
}

.not-found-action:hover {
  color: #fff;
  background: var(--color-primary-dark);
}

.not-found-action svg {
  width: 15px;
  height: 15px;
}
</style>
