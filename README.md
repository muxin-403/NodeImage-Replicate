# Nodeimage 克隆版

对 [Nodeimage](https://www.nodeimage.com) 的可自行部署复刻版。后端使用 Express、SQLite 和 sharp，前端使用 Vue 3、TypeScript、Vite 与 [shadcn-vue](https://www.shadcn-vue.com/)。

[演示网址](https://tc.lxvps.eu.org/) · [更新记录](CHANGELOG.md)

## 功能

- 点击、拖拽和剪贴板粘贴上传，支持多文件。
- JPEG、PNG、GIF、WebP、AVIF 图片处理，可选 WebP 压缩和文字水印。
- 历史记录、分页、批量复制、批量删除和到期自动删除。
- 直链、HTML、Markdown、BBCode 链接格式。
- API Key、上传 API、用户管理、品牌设置和注册开关。
- 本地存储或 WebDAV 存储。WebDAV 图片始终通过 Nodeimage 代理，不向浏览器暴露后端地址。
- 手动/定时备份、S3 兼容备份目标、Webhook。
- 浅色/深色主题和移动端响应式界面。

## 存储与代理

图片记录保存相对于存储根目录的对象键。图片 URL 始终类似：

```text
https://img.example.com/uploads/2027/01/xxxxxxxxxxxx.webp
```

启用 WebDAV 后，Nodeimage 会使用服务端保存的凭据访问 WebDAV，并把图片流式转发给浏览器。WebDAV endpoint、用户名、密码不会返回给浏览器，也不会出现在图片链接中。

切换默认存储只影响之后的上传。历史本地图片仍从本地读取，历史 WebDAV 图片仍从原 WebDAV 配置读取。已有 WebDAV 图片时，不应直接修改 endpoint 或远程根目录，否则旧对象会失联。

### 在管理界面配置 WebDAV

1. 使用管理员账号登录。
2. 打开“设置 → 存储”。
3. 填写 WebDAV 地址、远程根目录、用户名和密码。
4. 先执行“测试连接”，再保存并启用 WebDAV。

Nextcloud 通常使用类似下面的地址：

```text
https://cloud.example.com/remote.php/dav/files/YOUR_USER/
```

建议使用应用密码，不要使用主账号密码。

### 凭据加密

通过管理界面保存 WebDAV 密码前，需要设置独立且稳定的 `CONFIG_ENCRYPTION_KEY`：

```bash
openssl rand -base64 32
```

将输出保存到环境变量或 Docker Secret。不要使用默认的 `SESSION_SECRET`。修改该密钥后，已经保存的密码将无法解密，需要重新填写。

也可以只通过环境变量提供 WebDAV 配置：

```env
WEBDAV_URL=https://dav.example.com/remote.php/dav/files/user
WEBDAV_ROOT=nodeimage
WEBDAV_USERNAME=nodeimage
WEBDAV_PASSWORD=replace-me
```

### 私网 WebDAV

为防止 SSRF，Nodeimage 默认拒绝 loopback、私网和云元数据地址。若 WebDAV 服务位于可信局域网，显式设置：

```env
WEBDAV_ALLOW_PRIVATE_NETWORK=true
```

只应在你控制 WebDAV 目标时开启。

## 本地开发

要求 Node.js 24，与项目 `engines` 和 Docker 镜像保持一致。

```bash
npm ci
npm run dev
```

另开终端启动前端：

```bash
cd web
npm ci
npm run dev
```

Vite 会把 `/api` 和 `/uploads` 代理到 `http://localhost:7878`。生产构建：

```bash
cd web
npm run build
```

默认构建目录为 `web/dist`。Nodeimage 在生产环境从该目录提供 SPA，并保留 `/api`、`/uploads`、`/about` 和 `/privacy` 路由。

## 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `PORT` | HTTP 监听端口 | `7878` |
| `HOST` | 监听地址 | `0.0.0.0` |
| `STORAGE_ROOT` | SQLite、本地图片和临时文件根目录 | 应用目录 |
| `SESSION_SECRET` | Cookie 会话签名密钥，生产环境必须修改 | 不安全的开发值 |
| `CONFIG_ENCRYPTION_KEY` | WebDAV 密码加密密钥 | 未设置 |
| `STORAGE_DRIVER` | 强制默认存储为 `local` 或 `webdav` | 管理界面设置 |
| `WEBDAV_ALLOW_PRIVATE_NETWORK` | 允许访问私网 WebDAV | `false` |
| `WEBDAV_URL` / `WEBDAV_ROOT` / `WEBDAV_USERNAME` / `WEBDAV_PASSWORD` | 通过环境变量提供 WebDAV 配置 | 未设置 |
| `BASE_URL` | 对外公开地址，反向代理场景建议设置 | 自动推断 |
| `TRUST_PROXY` | Express 可信反向代理配置 | 兼容模式 |
| `UPLOAD_MAX_FILE_MIB` | 单文件上限，范围 1–100 | `100` |

完整示例见 [.env.example](.env.example)。

## Docker

GitHub Actions 会在 `main` 分支更新后运行测试，并向 GitHub Container Registry 发布多架构镜像：

```text
ghcr.io/muxin-403/nodeimage-replicate:latest
ghcr.io/muxin-403/nodeimage-replicate:sha-<commit>
```

拉取并运行已发布镜像：

```bash
mkdir -p ./nodeimage/{data,uploads}
docker run -d --name nodeimage_clone \
  --restart unless-stopped \
  -p 7878:7878 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e CONFIG_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  -v "$PWD/nodeimage/uploads:/app/uploads" \
  -v "$PWD/nodeimage/data:/app/data" \
  ghcr.io/muxin-403/nodeimage-replicate:latest
```

也可以在本地构建镜像：

```bash
docker build -t nodeimage_clone:local .
```

直接运行：

```bash
mkdir -p ./nodeimage/{data,uploads}
docker run -d --name nodeimage_clone \
  --restart unless-stopped \
  -p 7878:7878 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e CONFIG_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  -v "$PWD/nodeimage/uploads:/app/uploads" \
  -v "$PWD/nodeimage/data:/app/data" \
  nodeimage_clone:local
```

Compose 示例：

```yaml
services:
  nodeimage:
    image: ghcr.io/muxin-403/nodeimage-replicate:latest
    ports:
      - "7878:7878"
    restart: unless-stopped
    environment:
      SESSION_SECRET: replace-with-a-long-random-secret
      CONFIG_ENCRYPTION_KEY: <your-32-byte-random-secret>
      BASE_URL: https://img.example.com
      WEBDAV_ALLOW_PRIVATE_NETWORK: "false"
    volumes:
      - ./nodeimage/uploads:/app/uploads
      - ./nodeimage/data:/app/data
```

打开 `http://localhost:7878`，默认账号为 `admin` / `admin`。首次登录后应立即修改密码。

## 测试

后端使用 Node.js 内置测试运行器：

```bash
npm test
```

前端检查和构建：

```bash
cd web
npm test -- --run
npm run build
```

CI 会先执行后端测试、前端测试和生产构建，再发布 `linux/amd64`、`linux/arm64` Docker 镜像。可以在 GitHub 的 Actions 页面手动触发 `CI, Build & Publish`。

## 备份与升级

手动或定时备份会生成包含 SQLite 数据库和已索引图片的应用归档。使用 WebDAV 时，备份逻辑会通过存储适配器处理远端对象；恢复失败时会保留旧数据并拒绝可能覆盖未知远端对象的半恢复操作。

当前版本支持导出远端图片，但包含 WebDAV 图片的备份不能直接在管理界面恢复。恢复接口会返回 `409`，以避免在外部存储不支持原子回滚时覆盖现有对象；这种情况下应在空部署或独立 WebDAV 根目录中执行受控恢复。

WebDAV 服务端自身仍应配置快照或版本控制，形成独立于 Nodeimage 的第二层保护。

升级前建议下载并保存当前版本备份。新版本数据库新增存储来源字段，旧版本 Nodeimage 可能无法恢复新版本生成的备份。回滚时应同时恢复数据库、本地 `uploads/` 和当时的 WebDAV 快照。

## API

上传示例：

```bash
curl -X POST "https://img.example.com/api/upload" \
  -H "X-API-Key: YOUR_API_KEY" \
  -F "image=@/path/to/image.jpg"
```

网页端会先在浏览器中把静态图片缩放到最长边 1920 并转换为 WebP，再最多并行上传 2 张。此时会附带内部的 `clientOptimized=true` 字段，让服务端校验后跳过重复转码；直接调用 API 时不需要设置该字段，仍可使用原有的服务端压缩流程。

接口列表：

- `POST /api/upload`
- `GET /api/images`
- `GET /api/v1/list`
- `POST /api/images/delete`
- `DELETE /api/v1/delete/:id`
- `GET /api/user/status`
- `GET /api/user/api-key`
- `POST /api/user/regenerate-api-key`

API 返回的所有图片地址都使用当前 Nodeimage 实例的 `/uploads/...` 地址。
