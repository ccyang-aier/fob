# Fob · Fusion One Book

Fob 是面向团队的在线知识库。成员阅读和检索有权访问的内容，知识库所有者与管理员通过导入和内容维护操作更新资料。

- [产品边界与架构](docs/architecture/fob-product-boundaries.md)
- [在线知识库实施与验证](.spec/tasks/fob-online-only.md)
- [前端开发规则](AI_FRONTEND_RULES.md)
- [组件组织、共享边界与性能约束](docs/architecture/code-organization.md)

## 本机开发

要求 Node.js 22+、pnpm 10.29.3、Bun。基础设施使用 Docker Compose；Windows 默认通过 WSL `Ubuntu-22.04` 调用 Docker，可在生成的本机配置里指定 `KNOWLEDGE_WSL_DISTRO`。

```powershell
pnpm install --frozen-lockfile
pnpm dev:init
pnpm infra:up
pnpm database:init
pnpm knowledge:jobs:init
pnpm dev:all
```

`dev:init` 生成当前仓库自己的 `.env.fob.local` 与 Web `.env.local`，不会读取 Fouc 配置或覆盖已有本机配置值。`infra:up` 建立独立基础设施、验证数据库/Redis/存储，并在 Windows 同步 WSL 地址。`dev:all` 启动或复用当前仓库的服务，命令结束后服务继续运行并自动刷新源码；遇到其他仓库占用端口时拒绝冒用。

| 服务 | 默认地址 |
| --- | --- |
| Web | `http://127.0.0.1:3001` |
| 业务 API、MCP | `http://127.0.0.1:8721` |
| PostgreSQL | 主机端口 `55433`，独立 `fob` 数据库 |
| Redis | 主机端口 `56380`，独立实例 |
| S3 / 管理台 | 主机端口 `59010` / `59011`，独立 bucket |
| Python 媒体服务（单独启动） | `http://127.0.0.1:8920` |

开发服务日志位于 `.runtime/dev/`。`FOB_DEV_WORKER=1` 启动作业消费者；完整媒体解析仍需单独启动 Python 服务，真实 AI 功能仍需配置模型。登录后可创建在线知识库或访问已获授权的知识库。公开文档可通过发布链接阅读。

媒体服务在 `services/media-worker` 中建立自己的 `.venv`，安装该目录 `requirements.txt`（运行）或 `requirements-dev.txt`（测试）后，从仓库根目录运行 `pnpm media:dev`。该命令监听 `media_worker/` 下的 Python 源码并自动重启服务，Windows 后台开发会话也支持重载。启动适配只传递媒体配置，复用当前 Fob 的 token 与 S3 origin，不把数据库或模型密钥传入媒体子进程；Windows 的 WSL 存储地址也随当前配置使用。

邮箱验证未配置 SMTP 时，验证链接只写入 Fob 自己的服务日志。正式使用应设置 SMTP 和对应 OAuth 应用；注册、登录、密码恢复等复用原身份实现，Cookie 使用 `fob` 前缀。

## 开通读者

读者先注册并验证邮箱。运维使用目标部署的受保护环境配置执行授权，在本机开发环境运行以下命令：

```text
bun --env-file=.env.fob.local backend/server/scripts/provision-knowledge-reader.ts <knowledge-base-id> <verified-email>
```

命令为该账号开通指定知识库的 `viewer` 角色。用户登录后可在知识库切换器看到已有权限的在线知识库，文档仍按实际 ACL 加载。

## 代码结构

```text
src/                       Next.js Web 前端、原布局与基础交互
  features/knowledge/      在线知识库、只读正文与维护入口
  features/identity/       账号与认证交互
  features/settings/       通用、外观、语言与关于
  features/companion/      原小精灵完整实现
  shell/                   导航、顶栏、页签与圆角主容器
backend/server/            TypeScript/Bun 业务服务、MCP 与作业入口
shared/                    纯文档语义、协议、知识与资源契约
services/media-worker/     Python 多模态处理服务
scripts/                   独立启动、部署初始化与完整性校验
```

每个知识库是独立的资源授权与数据边界。侧栏目录负责库内导航，顶端切换器负责跨库选择。正文阅读、搜索、评论、订阅、文件预览和账户设置通过各自入口访问。

## 检查与构建

```powershell
pnpm typecheck
pnpm server:typecheck
pnpm shared:typecheck
pnpm architecture:verify
pnpm i18n:verify
pnpm lint
pnpm build
pnpm server:build
```

`architecture:verify` 检查 886 个知识库/小精灵基线文件、已记录的精确产品适配及明确删除记录，以及无桌面/兄弟产品运行依赖。`.spec/source-baseline.json` 的来源提交仅用于溯源；运行校验不需要 Fouc 仓库。后续正式演进知识库时，应审阅并更新对应适配摘要与哈希，不能删除完整性保护来绕过检查。

领域测试可通过 `pnpm shared:test`、`pnpm knowledge:test`、`pnpm server:test`、`pnpm test:frontend` 执行；涉及数据库/对象存储的套件需要 Fob 自己的 `.env.fob.local`。当前功能的验证范围见在线知识库任务记录。

## 独立生产部署

前端沿用 Next.js 静态导出，`Dockerfile.web` 构建后由 Nginx 提供静态文件及 `/api`/WebSocket 反向代理；`Dockerfile.server` 提供业务服务和独立 worker，Python 服务单独构建。部署文件不引用兄弟目录。

从 `.env.example` 创建服务器自己的受保护环境文件，填写独立数据库/Redis/存储/认证密钥，以及 `FOB_PUBLIC_WEB_ORIGIN`、`FOB_PUBLIC_S3_ORIGIN`。两个公开 origin 使用 HTTPS；S3 origin 必须同时被浏览器和容器访问，并正确转发到对象存储。Web 的 API origin 在构建时固定为公开 Web origin，Nginx 将 API 和知识库资源事件转发到业务服务。

```bash
docker compose --env-file /secure/fob.env -f compose.production.yaml up -d postgres redis minio
docker compose --env-file /secure/fob.env -f compose.production.yaml run --rm database-init
docker compose --env-file /secure/fob.env -f compose.production.yaml run --rm queue-init
docker compose --env-file /secure/fob.env -f compose.production.yaml run --rm storage-init
docker compose --env-file /secure/fob.env -f compose.production.yaml up -d --build
```

入口 TLS 由部署环境的反向代理提供；默认 Web/S3 容器端口只绑定主机 loopback。数据库运行角色为非超级用户、无 BYPASSRLS，并由独立管理员初始化表与权限。生产镜像需要实际构建运行后才能视为部署验收，配置校验不能代替这一步。

## 数据交接

已有在线库继续使用原正文、历史快照和附件。旧浏览器文件夹和 IndexedDB 数据由原来源保管。管理员可将 TXT、Markdown 和受支持的文件显式导入在线库。

Fob 使用独立账号、数据库、对象存储和运行配置。外部系统通过授权 API 或 MCP 连接。
