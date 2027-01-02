# Nodeimage 全站视觉还原交接

更新时间：2027-01-02
工作目录：`D:\Work\NodeImage`
当前分支：`main`，跟踪 `origin/main`

## 1. 当前状态

本轮已按公开站点 `https://www.nodeimage.com` 的结构和本地旧版 CSS 完成全站前端视觉还原：

- 上传主页、历史、API、关于、隐私、404。
- 登录、修改账号密码、确认删除、图片预览。
- 通知层。
- 独立管理员面板。
- 浅色、深色、跟随系统。
- 1440px、768px、390px 响应式布局。

现有上传优化、上传队列、历史批处理、API Key、WebDAV、备份恢复、用户管理、版本检查等功能均已保留。

本轮已获用户明确授权提交、推送 `main` 并监控 GitHub Actions。工作流只构建和发布 GHCR 镜像，不执行应用部署。不要 reset、checkout 或清理用户已有的工作区内容。

## 2. 路由与布局

主要入口：

- `/`：`MainView.vue`，通过 `?view=upload|history|api` 切换主站内部视图。
- `/history`：重定向到 `/?view=history`。
- `/api`：重定向到 `/?view=api`。
- `/settings`：重定向到 `/admin`。
- `/admin`：需要登录和管理员权限。
- `/about`、`/privacy`：独立静态页。
- 其他路径：原站风格 404。

`App.vue` 在非管理路由渲染 `AppHeader`、`.container/.main` 和 `SiteFooter`；`/admin` 使用 `AdminView.vue` 自己的紫色管理布局，不渲染主站导航和页脚。

登录后跳转行为：

- 未登录点击历史或 API，会打开登录弹窗并保留目标视图。
- 直接访问受保护 URL 时，路由守卫会写入 `redirect`。
- 登录成功后会跳转到原目标；会话过期后重新登录也会重载历史/API 数据。

## 3. 视觉基础设施

`web/src/main.ts` 按以下顺序加载样式：

```text
web/src/assets/index.css
public/assets/css/main.css
public/assets/css/notification.css
public/assets/css/custom.css
```

原站 CSS 后加载，用于覆盖 Tailwind 和 shadcn-vue 的现代视觉。管理页额外加载 `web/src/assets/admin-original.css`，所有规则限定在 `.ni-admin` 下。

`Dockerfile` 的 `web-build` 阶段已增加：

```dockerfile
COPY public /build/public
```

用于满足 Vite 构建时对 `../../public/assets/css/*` 的引用。

## 4. 主站与页面

### Header

`web/src/components/layout/AppHeader.vue`

- 原站 45px 贴顶导航，最大宽度 1200px。
- 上传态显示 API、历史、管理员入口、用户菜单和主题按钮。
- 历史/API 态显示“返回”。
- 关于/隐私显示返回主页和另一静态页入口。
- 820px 以下收为菜单按钮，390px 下保持可操作。
- 历史数量角标由 `nodeimage:stats` 事件更新。

### 上传主页

`web/src/views/HomeView.vue`

- 原站 `flip-card` 300px 翻面卡、文件夹插画和虚线拖拽区。
- 翻面设置面内滚动。
- 图片处理：WebP、质量滑杆。
- 水印：自动水印、水印内容。
- 便捷功能：自动复制、自动删除、保留天数。
- 真实上传百分比、原站手势遮罩和阶段文字。
- 拖拽、点击、粘贴上传。
- 最多 2 路并发、一次退避重试、额度截断、失败隔离。
- 静态图上传前最长边 1920 的 WebP 优化。
- GIF、APNG、动态 WebP、AVIF 原文件保护。

### 历史

`web/src/views/HistoryView.vue`

- 原站历史卡、140px 图片区、四种格式按钮和批量栏。
- 每页 20 张。
- 全选、单张选择、批量复制、批量删除、单张删除。
- WebDAV 标记、预览、分页、空状态和加载状态。
- 缩略图预览与删除按钮已拆成同级交互元素，避免键盘双动作。
- 登录态恢复后自动重新请求。

### API

`web/src/views/ApiView.vue`

- 原站白卡、API Key 区和深色 cURL 代码块。
- API Key 默认遮罩。
- 必须在明确点击“显示”后，示例代码才填入真实 Key；未显示时使用 `YOUR_API_KEY`。
- 保留复制、重新生成和确认框。
- 示例 origin 使用当前 `window.location.origin`。

### 静态页与 404

- `AboutView.vue`：7 个本地化章节。
- `PrivacyView.vue`：7 个本地化章节。
- `SiteFooter.vue`：四栏深色页脚，动态年份和品牌名。
- `NotFoundView.vue`：原站风格 404 卡片。

## 5. 通知与弹窗

通知：

- `web/src/lib/notify.ts`
- `web/src/components/layout/NiNotifications.vue`
- 生产代码不再引用 `vue-sonner`。
- 支持 success/info/warning/error、自动关闭、手动关闭、说明、操作、队列上限和减少动效。

弹窗：

- 登录、改密使用原站 `auth-modal` 风格。
- 确认框使用原站白色卡片和蓝/红按钮。
- 图片预览使用全屏黑色遮罩、顶部缩放工具栏、拖拽和缩放重置。
- `Dialog.vue` 支持 `unstyled`，并使遮罩/内容层级高于主站和管理导航。

## 6. 管理面板

`web/src/views/AdminView.vue`

- 紫色渐变背景、玻璃顶部导航、176px 玻璃侧栏、白色卡片外壳。
- 概览统计使用真实 API，并用 `Promise.allSettled` 隔离部分失败。
- 明确标注最近图片仅属于当前管理员。
- 六个栏目：
  - 概览统计
  - 用户管理
  - 图片存储
  - 品牌与注册
  - 备份恢复
  - 版本信息
- 1200px 以下侧栏改为横向 sticky 导航并放在内容之前。
- 390px 下无页面级横向溢出，导航自身横向滚动。

## 7. 后端必要改动

现有业务 API 契约、数据库结构和 TypeScript 业务类型未改变。

仅做了两项与前端还原直接相关的兼容处理：

1. 品牌副标题默认值从 NodeSeek 专属文案改为“轻量、可靠的图片上传与分享”。
2. Express 对 `Accept: text/html` 的精确 `GET /api` 返回 `302 /?view=api`，避免与 API 前缀冲突；Vite 代理对同一浏览器导航请求绕过代理并交给 SPA。

## 8. 验证记录

已通过：

```powershell
npm run test:all
npm run build:web
git diff --check
```

结果：

- 后端 13/13。
- 前端 8 个测试文件、27/27。
- `vue-tsc -b` 和 Vite 生产构建通过。
- 生产代码无 `vue-sonner` 引用。

浏览器实测：

- 1440px、768px、390px 主站。
- 1440px 和 390px 管理页。
- 浅色与深色。
- 登录、改密、确认框、图片预览。
- 历史真实上传卡片、批量选择、预览。
- `/history`、`/api`、`/settings` 重定向。
- `/api` 示例默认使用 `YOUR_API_KEY`。

测试时上传的本地图标和记录已清理。

## 9. 提交与 CI

- 提交分支：`main`，远端 `origin` 为 `https://github.com/lx969788249/nodeimage_clone.git`。
- 工作流：`.github/workflows/docker-build.yml`，名称为 `CI, Build & Publish`。
- 触发：推送到 `main`、推送 `v*` 标签、Pull Request 或手动触发。
- `test` Job：后端依赖安装与测试、前端依赖安装与测试、前端生产构建。
- `build-and-push` Job：在测试通过后构建 `linux/amd64`、`linux/arm64` 镜像并发布到 GHCR。
- PR 只运行测试，不发布镜像。

提交和推送后需要等待该工作流完成；若失败，应先查看具体 Job 日志再修复，不应跳过失败状态。

## 10. 未验证项

- 当前 Windows 环境没有 Docker CLI，因此 Dockerfile 的修复未执行实际镜像构建。CI 的 Docker 构建应作为最终确认。
- 未对线上 `https://www.nodeimage.com` 做逐像素自动化对比；本轮依据已抓取结构、原站 CSS 和浏览器多断点实测完成。
- 未测试 Firefox、Safari/WebKit。

## 11. 可选后续清理

- `web/src/views/SettingsView.vue` 和 `web/src/components/settings/ImagePreferencesCard.vue` 已不再被路由使用；上传偏好已迁移到首页翻面卡。可在确认无后续复用计划后删除。
- `web/package.json` 仍保留未使用的 `vue-sonner` 依赖，可在依赖清理时移除。
- 如需更严格像素级还原，可继续用真实原站截图做 1440/768/390 的视觉回归基线。

## 12. 禁止事项

- 不要重置或清理当前未提交改动。
- 后续新增提交、推送或部署仍须获得用户明确授权；本轮仅授权提交、推送并监控 CI。
- 不要在截图、日志、文档或提交中输出 API Key、密码、WebDAV 凭据或订阅令牌。
- 不要改回仅由 URL 显示完整 API Key 的行为。
- 不要移除浏览器上传优化、两路队列、服务端快速路径或 WebDAV 代理。

## 13. 新会话起始提示

```text
继续 D:\Work\NodeImage 的 SESSION_HANDOFF.md。
先读取交接文档并运行 npm run test:all、npm run build:web、git diff --check。
本轮视觉还原已完成；如需继续，优先执行 Docker/CI 验证、真实原站像素对比或文档清理。
后续提交、推送或部署前，确认用户是否明确授权。
```
