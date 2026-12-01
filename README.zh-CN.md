<!-- Modified from Cloudflare Agentic Inbox by the liudongbao fork. -->
# Agentic Inbox 私有网页邮箱试点

[产品需求与交付总表](docs/product-requirements.zh-CN.md)

简体中文 · [English](README.md)

本项目基于 [Cloudflare Agentic Inbox](https://github.com/cloudflare/agentic-inbox) 的固定提交 [48039bb](https://github.com/cloudflare/agentic-inbox/tree/48039bb6785af34e592c2966f87cde2b255c4c80)。这是独立维护的单运营者、多站点网页邮箱，使用 Cloudflare Workers、SQLite Durable Objects、R2、Email Routing 和 Email Sending。

上游与本分支沿用 [Apache 2.0 许可证](LICENSE)，本分支由 Cloudflare 之外的维护者开发。

## 修改内容

- **依赖修复**。对齐 React Router 运行库与构建工具，升级 Tiptap、Zod，移除试点未使用的 AI/MCP 依赖。初次审计结果及适用时间见试点记录。
- **身份验证**。Worker 校验 Cloudflare Access 签名、audience 和指定运营者身份。网页入口受保护，关闭预览地址，生产 AI 自动草稿和 MCP 保持关闭。
- **收信**。按 SMTP 信封收件人选中邮箱，只接收允许且已初始化的地址。可选转发在原信和附件存储完成后执行。
- **发信**。等待服务返回提交结果后保存已发送副本。明确拒发、部分收件人接收、结果未知分别提示，保留服务生成的 Message-ID 供线程回复使用。
- **附件**。写信、回复、转发、草稿支持附件，转发预填原附件。结构化接口传字节，普通文本附件通过明确的 Base64 MIME 编码发送。
- **首页**。卡片与列表都优先显示有未读邮件的邮箱，并以颜色标识。中英文、显示布局与跟随系统／浅色／深色分别保存偏好。
- **阅读窗**。舒适／紧凑列表，右侧／下方／关闭阅读窗。刷新后保留选择，关闭分栏时提供可用键盘操作的返回列表入口。
- **搜索**。可选当前邮箱或全部已配置邮箱，支持发件人、日期和附件筛选。跨邮箱结果按邮箱显示有限预览，提示部分失败，并打开所属邮箱。日期筛选按 UTC。
- **客服跟进**。按邮箱维护待回复、等对方和已处理状态，新来信重新打开已跟进的会话。常用文字模板按邮箱保存，插入草稿后人工编辑发送。
- **发件身份**。写信和草稿预览显示当前实际发件地址。
- **订单邮件**。通过可选命名服务绑定，为一个明确配置的启用邮箱提供脱敏投递历史。原发与补发分开显示，补发须经界面确认和服务端防重校验。未配置绑定时不提供该入口。
- **批量操作**。选择当前页会话，批量已读、未读、归档、移动、移入回收站、下载附件或导出。导出为含标准 .eml 的 ZIP，附件嵌入各自邮件。每批上限 32 MiB，.eml 编码开销计入上限。打印预览采用纯文本，转发获接收后可选移入回收站。
- **整理**。按邮箱管理多标签、发件域名与主题规则、只读试运行、默认企业／个人分类及收件箱稍后提醒。新回复解除待到期提醒，旧无线程 ID 的邮件按单封提醒。
- **签名**。在邮箱设置编辑可选的纯文本签名。

邮箱工具通过合成邮件进行了文件夹范围、附件 ZIP 字节、打印、成功和拒发转发回归。显示偏好使用 16 个合成邮箱测试过刷新、直达链接和窄屏。这些属于前序合成检查，固定整理功能版及正式回读结果见试点记录。每项实收范围见对应记录。

## 使用与验收

1. 通过当前 Worker 的 Cloudflare Access 策略登录。
2. 为 `EMAIL_ADDRESSES` 中的地址初始化邮箱。
3. 使用写信、回复或转发。转发预填原附件，外部邮箱实收后才能确认送达。
4. 正式切换前验证公网收信、回复线程、附件校验及发信认证，记录旧服务和同域其他地址的恢复方式。

| 站点代号 | 用途 | 已记录结果 |
| --- | --- | --- |
| Site A | 正式客服邮箱 | Cloudflare 处理公网来信，Gmail 验了收信及原线程回复。QQ 验了写信、回复、转发及附件字节。 |
| Site B | 同一 Worker 的第二个正式客服邮箱 | Gmail、QQ 验了投递、原线程回复与附件字节。[验收记录](docs/pilot-notes.zh-CN.md#第二个正式域名) |

[AI 草稿与指定邮箱 MCP 试点](docs/pilot-notes.zh-CN.md#ai-草稿与指定邮箱-mcp-试点)使用隔离回环 Worker，只提供列举、读取和起草。生产 MCP 保持关闭。

本实例供一个运营者管理已配置的邮箱。部分送达后重试前核对服务活动日志。新增域名逐域验收公网收信、发信和回复。第一个正式站点关闭可选自动转发。

## 本地开发

使用 Node.js 22 或更高版本与 npm。示例配置使用保留示例地址。本地服务绑定回环地址，使用本地资源和合成邮件。

```sh
npm ci
npm run typecheck
npm run build
npm run dev
```

自动回归使用本地 Cloudflare 邮件构造替身。

```sh
npx --no-install esbuild pilot-regression.test.ts --bundle --platform=node --format=cjs --alias:cloudflare:email=./test-support/cloudflare-email.ts --outfile=.wrangler/pilot-regression.test.cjs
node --test .wrangler/pilot-regression.test.cjs
```

## 部署私有 Worker

1. 修改 [wrangler.jsonc](wrangler.jsonc) 中的示例 Worker、存储、域名和地址，创建私有 R2 bucket，关闭预览 URL。
2. 首次部署使用 `workers_dev: false`，Wrangler 按配置迁移创建 SQLite Durable Object 类。
3. 为目标 Worker 主机名创建 Cloudflare Access 应用，仅允许指定运营者。配置 `POLICY_AUD`、`TEAM_DOMAIN`、`ACCESS_OPERATOR_EMAIL`。`TEAM_DOMAIN` 支持团队 URL 或证书端点，示例字段见 [.dev.vars.example](.dev.vars.example)。
4. Access 配好后启用 Worker 主机名，核对匿名访问首页、静态资源、API 会要求登录，获准运营者可进入。
5. 为发件身份配置 Email Sending，先对自有测试邮箱实收并下载比对附件。
6. 核清旧依赖后逐地址添加 Email Routing。启用 `INBOUND_FORWARD_TO` 时使用已验证目的地，并验原信和附件两边实收。

上传前运行 `npm run build` 与 `npx wrangler deploy --dry-run`，记录实际 Git 提交和 Cloudflare 版本 ID。

[试点记录](docs/pilot-notes.zh-CN.md)包含过程与限制，[使用部署与经验总结](docs/operations.zh-CN.md)包含日常操作、验收和回滚。

- [多站集成记录](docs/multi-site-integration.zh-CN.md)

- [跨邮箱批量处理](docs/mail-bulk.zh-CN.md)

[显示、语言与选项说明（候选）](docs/display-help.zh-CN.md)
