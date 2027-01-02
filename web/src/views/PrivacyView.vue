<script setup lang="ts">
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-vue-next'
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
          <ShieldCheck :size="27" />
        </div>
        <div>
          <p class="hero-eyebrow">PRIVACY &amp; DATA CONTROL</p>
          <h1>隐私协议</h1>
          <p class="hero-subtitle">了解 {{ branding.branding.name }} 如何处理账户、图片与部署配置数据。</p>
        </div>
      </header>

      <nav class="page-actions" aria-label="页面操作">
        <RouterLink to="/" class="text-action">
          <ArrowLeft :size="16" />
          返回首页
        </RouterLink>
        <RouterLink to="/about" class="text-action">
          <ShieldCheck :size="16" />
          关于本站
        </RouterLink>
      </nav>

      <div class="notice">
        <strong>提示</strong>
        <span>
          本协议描述本项目的默认数据处理能力。当前实例的运营者可能根据部署环境调整存储、备份和保留策略，
          具体事项应以运营者补充公告为准。
        </span>
      </div>

      <div class="static-body">
        <section id="collection">
          <h2>数据收集</h2>
          <p>
            为提供账户与图床服务，站点会处理用户名、密码哈希、账户等级、创建时间、API Key、登录会话，以及图片文件、
            缩略图、文件大小、尺寸、上传时间和存储位置等必要信息。
          </p>
          <p>
            站点还可能记录维持服务安全所需的请求信息，例如接口错误、认证失败和清理任务状态。除非运营者另行明确启用，
            本项目不内置第三方广告或跨站行为追踪。
          </p>
        </section>

        <section id="purpose">
          <h2>使用目的</h2>
          <p>
            上述数据用于完成身份认证、上传与展示图片、执行历史记录和删除操作、限制滥用、排查故障、生成备份以及维护服务安全。
            数据不会仅因视觉展示或统计分析而被上传到与当前部署无关的服务。
          </p>
          <p>
            如果运营者启用 S3、Webhook、WebDAV 或其他外部服务，相关图片与备份数据会按照其配置发送到对应服务商；
            运营者应在部署前评估这些接收方的隐私和安全政策。
          </p>
        </section>

        <section id="accounts">
          <h2>本地账户与凭据</h2>
          <p>
            本站使用独立账户体系，不需要 NodeSeek 或其他第三方账户。密码以不可逆哈希形式保存；API Key 用于授权自动化请求，
            可随时在账户页面重置。
          </p>
          <p>
            登录状态依赖浏览器 Cookie 会话。注销、修改密码、重置 API Key 或管理员删除账户后，相应凭据或会话可能立即失效。
            请勿在公共设备上保持登录，也不要通过截图或日志泄露密钥。
          </p>
        </section>

        <section id="storage">
          <h2>WebDAV 与备份</h2>
          <p>
            启用 WebDAV 时，上游地址、用户名和密码仅由服务端用于代理图片读写。保存到数据库的 WebDAV 密码会加密，
            管理接口不会返回明文密码；浏览器通常只会收到图片 ID 和本站公开链接。
          </p>
          <p>
            备份可能包含账户、图片记录和后端存储的配置密文。管理员应将备份下载、对象存储和 Webhook 凭据视为高敏感数据，
            使用受信网络、最小权限和独立加密存储进行保护。
          </p>
        </section>

        <section id="retention">
          <h2>保存与删除</h2>
          <p>
            图片和账户数据会保存至用户主动删除、自动删除期限到达、运营者清理或服务终止。删除请求会移除业务记录，
            并尽可能同步删除本地或远程对象；存储服务、备份副本及日志的实际清理时间由部署配置决定。
          </p>
          <p>
            公开图片链接可被搜索引擎、聊天工具或第三方缓存。即使本站删除原文件，其他服务保存的缓存副本也可能继续存在，
            因此不要上传需要严格保密的内容。
          </p>
        </section>

        <section id="rights">
          <h2>用户权利</h2>
          <p>
            用户可在功能范围内查看自己的上传历史、复制链接、删除图片、更新账户密码和重置 API Key。需要导出、更正或删除更多数据时，
            可通过当前实例运营者公布的联系方式提出请求。
          </p>
          <p>
            为保护账户和站点安全，运营者在处理请求前可能需要验证请求者身份；依法必须保留的数据或隔离的安全记录，
            可能在法律允许的期限内继续保存。
          </p>
        </section>

        <section id="contact">
          <h2>联系方式</h2>
          <p>
            若你在部署或使用本开源项目时发现隐私相关问题，可在
            <a :href="PROJECT_ISSUES_URL" target="_blank" rel="noopener noreferrer">GitHub Issues</a>
            提交不含敏感信息的问题报告。当前实例自身的隐私请求和运营者联系方式，以其部署公告为准。
          </p>
          <p>
            本协议可能随功能或部署方式变化而更新。继续使用服务前，请查看页面上的最新版本。
          </p>
        </section>
      </div>

      <footer class="static-card-footer">
        <span>最后更新：{{ year }} 年</span>
        <a :href="PROJECT_URL" target="_blank" rel="noopener noreferrer">
          查看项目源码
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
    radial-gradient(circle at 92% 10%, rgb(155 89 182 / 14%), transparent 28%),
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
  background: linear-gradient(135deg, #9b59b6, #667eea);
  border-radius: 16px;
  box-shadow: 0 10px 24px rgb(102 126 234 / 25%);
}

.hero-eyebrow {
  margin: 0 0 5px;
  color: #7d5ba6;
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

.notice {
  display: flex;
  gap: 12px;
  padding: 14px 16px;
  margin: 24px 42px 0;
  color: var(--color-text-secondary, #59636e);
  font-size: 0.86rem;
  line-height: 1.7;
  background: rgb(52 152 219 / 7%);
  border: 1px solid rgb(52 152 219 / 18%);
  border-radius: 8px;
}

.notice strong {
  flex: 0 0 auto;
  color: var(--color-primary, #3498db);
}

.static-body {
  max-width: 920px;
  padding: 4px 42px 32px;
  margin: 0 auto;
}

.static-body section {
  padding-top: 24px;
}

.static-body h2 {
  padding-bottom: 9px;
  margin: 0 0 14px;
  color: #7d5ba6;
  font-size: 1.2rem;
  font-weight: 600;
  border-bottom: 1px solid rgb(125 91 166 / 22%);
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

  .notice {
    margin: 18px 22px 0;
  }

  .static-body {
    padding: 0 22px 26px;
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

  .notice {
    margin: 14px 16px 0;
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
