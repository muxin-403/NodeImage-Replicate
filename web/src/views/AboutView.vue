<script setup lang="ts">
import { ArrowLeft, ExternalLink, Github } from 'lucide-vue-next'
import { PROJECT_ISSUES_URL, PROJECT_URL } from '@/lib/site-meta'
import { useBrandingStore } from '@/stores/branding'

const branding = useBrandingStore()
const year = new Date().getFullYear()
</script>

<template>
  <div class="static-page">
    <article class="static-card">
      <header class="static-hero">
        <div class="hero-mark" aria-hidden="true">
          <Github :size="26" />
        </div>
        <div>
          <p class="hero-eyebrow">SELF-HOSTED IMAGE HOSTING</p>
          <h1>关于 {{ branding.branding.name }}</h1>
          <p class="hero-subtitle">一个轻量、可自托管、重视数据掌控的图片上传与分享服务。</p>
        </div>
      </header>

      <nav class="page-actions" aria-label="页面操作">
        <RouterLink to="/" class="text-action">
          <ArrowLeft :size="16" />
          返回首页
        </RouterLink>
        <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer" class="text-action">
          <Github :size="16" />
          查看源码
        </a>
      </nav>

      <div class="static-body">
        <section id="introduction">
          <h2>服务简介</h2>
          <p>
            {{ branding.branding.name }} 提供图片上传、短期分享、历史记录和 API 接入能力。站点由部署者独立运行，
            图片、账户记录和配置保存在其控制的基础设施中，不依赖 NodeSeek 账户体系。
          </p>
          <p>
            本项目适合个人图床、团队内部素材收集和自托管服务实践。实际可用容量、访问策略和保留期限由当前站点运营者配置。
          </p>
        </section>

        <section id="features">
          <h2>核心特性</h2>
          <ul class="feature-list">
            <li><strong>多种上传方式：</strong>支持拖拽、点击选择与剪贴板粘贴。</li>
            <li><strong>浏览器端优化：</strong>静态图片可在上传前缩放并转换为 WebP，减少传输体积。</li>
            <li><strong>可控的图片处理：</strong>支持图片压缩、水印、自动复制链接和定时删除等选项。</li>
            <li><strong>完整的历史管理：</strong>支持分页浏览、批量选择、复制链接、删除和图片预览。</li>
            <li><strong>API 接入：</strong>可为自动化流程生成、查看、复制和重置个人 API Key。</li>
            <li><strong>本地与远程存储：</strong>图片可保存在本地目录，也可由服务端代理写入 WebDAV。</li>
          </ul>
        </section>

        <section id="architecture">
          <h2>技术架构</h2>
          <p>
            前端基于 Vue 3、TypeScript、Vite 与 Tailwind CSS 构建，后端使用 Express 提供认证、上传、历史、设置与备份接口。
            图片处理由 Sharp 完成，业务数据保存在 SQLite 中。
          </p>
          <p>
            浏览器上传队列限制并发，显示真实传输进度，并对繁忙状态和短暂网络错误进行一次退避重试。对于已经优化的 WebP，
            服务端可以复用客户端结果，避免重复转码；失败的上传或删除任务会进入可追踪的清理流程。
          </p>
        </section>

        <section id="storage">
          <h2>存储与备份</h2>
          <p>
            默认情况下，图片保存在站点数据目录，公开地址统一通过本站的 <code>/uploads/</code> 路径提供。
            启用 WebDAV 后，原图、缩略图、读取和删除均由服务端代理，浏览器不会获得上游地址或凭据。
          </p>
          <p>
            管理员可配置本地备份、S3 兼容对象存储或 Webhook 投递，并执行下载与恢复操作。备份目标、频率、保留数量和异地副本
            应由站点运营者根据实际部署环境另行确认。
          </p>
        </section>

        <section id="usage">
          <h2>使用规范</h2>
          <p>
            请勿上传违法、侵权、恶意或包含未授权敏感信息的内容。公开链接应视为可被持有链接者访问，不应将本服务用于秘密文件传输。
          </p>
          <p>
            账户、API Key 和 WebDAV 凭据仅限授权人员使用。站点运营者可以依据资源状况、安全要求或法律义务限制注册、上传和访问，
            并删除违反使用规范的图片或账户。
          </p>
        </section>

        <section id="open-source">
          <h2>开源与社区</h2>
          <p>
            本项目源码公开在
            <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer">{{ PROJECT_URL }}</a>。
            欢迎通过 Issue 报告可复现的问题、提出改进建议，或提交保持现有行为兼容的 Pull Request。
          </p>
          <p>
            二次部署者可以调整品牌、存储和备份配置。公开分发或商业部署前，请自行核对项目许可证、第三方依赖许可及所在地法规。
          </p>
        </section>

        <section id="contact">
          <h2>联系我们</h2>
          <p>
            代码问题、功能建议和部署疑问可通过
            <a :href="PROJECT_ISSUES_URL" target="_blank" rel="noopener noreferrer">GitHub Issues</a>
            反馈。提交日志或截图前，请移除密码、API Key、WebDAV 地址、订阅令牌和其他敏感信息。
          </p>
          <p>
            当前实例的运营者信息以本站实际公告为准；本项目不在此处虚构邮箱、赞助商或服务等级承诺。
          </p>
        </section>
      </div>

      <footer class="static-card-footer">
        <span>最后更新：{{ year }} 年</span>
        <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer">
          在 GitHub 上查看项目
          <ExternalLink :size="14" />
        </a>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.static-page {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.static-card {
  overflow: hidden;
  color: var(--color-text-primary, #333);
  background: var(--color-card-bg, #fff);
  border: 1px solid var(--color-border, #e0e6ed);
  border-radius: 10px;
  box-shadow: 0 8px 28px rgb(0 0 0 / 8%);
}

.static-hero {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 34px 42px 26px;
  background:
    radial-gradient(circle at 92% 10%, rgb(52 152 219 / 16%), transparent 28%),
    linear-gradient(135deg, rgb(52 152 219 / 8%), transparent 52%);
  border-bottom: 1px solid var(--color-border-light, #e9ecef);
}

.hero-mark {
  display: grid;
  flex: 0 0 auto;
  width: 58px;
  height: 58px;
  color: #fff;
  place-items: center;
  background: linear-gradient(135deg, var(--color-primary, #3498db), var(--color-primary-dark, #2980b9));
  border-radius: 16px;
  box-shadow: 0 10px 24px rgb(52 152 219 / 25%);
}

.hero-eyebrow {
  margin: 0 0 5px;
  color: var(--color-primary, #3498db);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.12em;
}

.static-hero h1 {
  margin: 0;
  color: var(--color-text-primary, #2c3e50);
  font-size: clamp(1.65rem, 3vw, 2.15rem);
  line-height: 1.25;
}

.hero-subtitle {
  margin: 8px 0 0;
  color: var(--color-text-secondary, #7f8c8d);
  font-size: 0.95rem;
}

.page-actions {
  display: flex;
  gap: 20px;
  padding: 13px 42px;
  background: var(--color-background-light, #f8f9fa);
  border-bottom: 1px solid var(--color-border-light, #e9ecef);
}

.text-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-primary, #3498db);
  font-size: 0.88rem;
  font-weight: 500;
  text-decoration: none;
}

.text-action:hover {
  color: var(--color-primary-dark, #2980b9);
  text-decoration: underline;
}

.static-body {
  max-width: 920px;
  padding: 12px 42px 32px;
  margin: 0 auto;
}

.static-body section {
  padding-top: 24px;
}

.static-body h2 {
  padding-bottom: 9px;
  margin: 0 0 14px;
  color: var(--color-primary, #3498db);
  font-size: 1.2rem;
  font-weight: 600;
  border-bottom: 1px solid color-mix(in srgb, var(--color-primary, #3498db) 25%, transparent);
}

.static-body p {
  margin: 0 0 12px;
  color: var(--color-text-primary, #333);
  font-size: 0.95rem;
  line-height: 1.85;
  text-align: justify;
  text-indent: 2em;
}

.static-body a {
  color: var(--color-primary, #3498db);
  overflow-wrap: anywhere;
  text-decoration: none;
}

.static-body a:hover {
  text-decoration: underline;
}

.static-body code {
  padding: 2px 5px;
  color: var(--color-code-text, #2980b9);
  font-family: "Courier New", monospace;
  font-size: 0.9em;
  background: var(--color-code-bg, #e8f4fd);
  border-radius: 4px;
}

.feature-list {
  display: grid;
  gap: 10px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.feature-list li {
  position: relative;
  padding: 10px 12px 10px 34px;
  color: var(--color-text-primary, #333);
  font-size: 0.92rem;
  line-height: 1.65;
  background: var(--color-background-light, #f8f9fa);
  border: 1px solid var(--color-border-light, #e9ecef);
  border-radius: 7px;
}

.feature-list li::before {
  position: absolute;
  top: 16px;
  left: 14px;
  width: 7px;
  height: 7px;
  content: "";
  background: var(--color-primary, #3498db);
  border-radius: 50%;
  box-shadow: 0 0 0 4px rgb(52 152 219 / 12%);
}

.static-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 42px;
  color: var(--color-text-tertiary, #999);
  font-size: 0.82rem;
  background: var(--color-background-light, #f8f9fa);
  border-top: 1px solid var(--color-border-light, #e9ecef);
}

.static-card-footer a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--color-primary, #3498db);
  text-decoration: none;
}

.static-card-footer a:hover {
  text-decoration: underline;
}

@media (max-width: 768px) {
  .static-page {
    padding: 12px;
  }

  .static-hero {
    gap: 14px;
    padding: 26px 22px 20px;
  }

  .hero-mark {
    width: 48px;
    height: 48px;
    border-radius: 13px;
  }

  .page-actions {
    padding: 12px 22px;
  }

  .static-body {
    padding: 8px 22px 26px;
  }

  .static-body p {
    text-align: left;
  }

  .static-card-footer {
    padding: 14px 22px;
  }
}

@media (max-width: 480px) {
  .static-page {
    padding: 0;
  }

  .static-card {
    border-right: 0;
    border-left: 0;
    border-radius: 0;
  }

  .static-hero {
    align-items: flex-start;
  }

  .hero-mark {
    display: none;
  }

  .page-actions {
    flex-wrap: wrap;
    gap: 10px 18px;
  }

  .static-body h2 {
    font-size: 1.1rem;
  }

  .static-card-footer {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
