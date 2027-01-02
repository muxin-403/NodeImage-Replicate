<script setup lang="ts">
import { computed } from 'vue'
import { PROJECT_ISSUES_URL, PROJECT_RELEASES_URL, PROJECT_URL } from '@/lib/site-meta'
import { useBrandingStore } from '@/stores/branding'

const branding = useBrandingStore()
const year = computed(() => new Date().getFullYear())
</script>

<template>
  <footer class="ni-site-footer" aria-label="页脚">
    <div class="ni-footer-content">
      <section class="ni-footer-section">
        <h4>相关项目</h4>
        <ul>
          <li>
            <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer">GitHub 源码</a>
          </li>
          <li>
            <a :href="PROJECT_RELEASES_URL" target="_blank" rel="noopener noreferrer">版本发布</a>
          </li>
        </ul>
      </section>

      <section class="ni-footer-section">
        <h4>站内导航</h4>
        <ul>
          <li><RouterLink to="/about">关于本站</RouterLink></li>
          <li><RouterLink to="/privacy">隐私协议</RouterLink></li>
        </ul>
      </section>

      <section class="ni-footer-section">
        <h4>快捷入口</h4>
        <ul>
          <li><RouterLink :to="{ path: '/', query: { view: 'api' } }">API 接口</RouterLink></li>
          <li><RouterLink :to="{ path: '/', query: { view: 'history' } }">上传历史</RouterLink></li>
        </ul>
      </section>

      <section class="ni-footer-section">
        <h4>联系我们</h4>
        <ul>
          <li>
            <a :href="PROJECT_ISSUES_URL" target="_blank" rel="noopener noreferrer">问题反馈</a>
          </li>
          <li>
            <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer">参与贡献</a>
          </li>
        </ul>
      </section>
    </div>

    <div class="ni-footer-copyright">
      <div>© {{ year }} {{ branding.branding.name }} · 保留所有权利</div>
    </div>
  </footer>
</template>

<style scoped>
.ni-site-footer {
  width: 100%;
  margin-top: auto;
  color: #999;
  background: #333;
}

.ni-footer-content {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 30px;
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 38px 100px 24px;
}

.ni-footer-section h4 {
  margin: 0 0 15px;
  color: #edd6ac;
  font-size: 1.1rem;
  font-weight: 600;
}

.ni-footer-section ul {
  padding: 0;
  margin: 0;
  list-style: none;
}

.ni-footer-section li {
  margin-bottom: 8px;
}

.ni-footer-section a {
  display: inline-block;
  padding: 2px 0;
  color: #999;
  font-size: 0.9rem;
  text-decoration: none;
  transition: color 0.25s ease, transform 0.25s ease;
}

.ni-footer-section a:hover {
  color: #edd6ac;
  transform: translateX(2px);
}

.ni-footer-copyright {
  border-top: 1px solid rgb(255 255 255 / 10%);
}

.ni-footer-copyright div {
  padding: 10px 20px;
  color: #999;
  font-size: 0.9rem;
  text-align: center;
}

@media (max-width: 768px) {
  .ni-footer-content {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
    padding: 30px 24px 20px;
  }

  .ni-footer-section:nth-child(3),
  .ni-footer-section:nth-child(4) {
    display: none;
  }

  .ni-footer-section h4 {
    font-size: 1rem;
  }

  .ni-footer-section a {
    font-size: 0.85rem;
  }
}

@media (max-width: 480px) {
  .ni-footer-content {
    grid-template-columns: 1fr;
    gap: 18px;
    padding: 26px 18px 18px;
  }

  .ni-footer-section:nth-child(3),
  .ni-footer-section:nth-child(4) {
    display: block;
  }
}
</style>
