# 试点记录

简体中文 · [English](pilot-notes.md)

起点为 Cloudflare Agentic Inbox 固定提交 `48039bb`。试点使用独立 Worker 和存储。公开库保留脱敏示例，实际账号配置存放在私有环境。

2026-11-28 初次试点通过干净锁文件安装、TypeScript、构建和 19 项自动测试，当时 npm advisory 审计对该锁文件报告已知漏洞为零。后续自动化和回滚版通过 29 项回归、类型、构建及本地 Workerd 测试。该历史审计不能证明未来依赖持续没有漏洞。

## 测试推进

1. 本地模拟直发、密送、转发、附件和线程头。明确拒发的模拟不会保存已发送副本。
2. 独立 Worker 通过 Access 限制入口，外部邮箱实收并检查 SPF、DKIM、DMARC，此阶段公网收信仍在旧服务。
3. 实际下载发现模拟未捕获的附件问题。TXT、PDF、DOCX、XLSX 下载成 Base64 文本，解码后才与原文件一致。
4. 改为向结构化接口传字节后，受测 PDF、Office 文件通过。TXT 仍多一个回车，改为针对普通文本附件构造明确的 Base64 MIME。
5. 新版主动发信的四种附件全部逐字节一致，认证通过。当时转发、回复虽被服务接受并存入已发送，外部尚未确认。
6. 后续 Cloudflare Activity 显示这两封信的目标服务器 TLS 连接失败。界面改为提示已提交投递，最终结果查服务日志，使用服务生成的 Message-ID 保持回复关系。
7. 更新后 QQ 实收写信、回复、手工转发三个样本，四种附件都逐字节一致。QQ 将回复归入原线程，In-Reply-To、References 匹配原邮件 Message-ID。本地 Worker 也验了带已知引用的入站回复进入正确 SQLite 会话。
8. 正式切换另验公网入站和原线程回复。第一个站点保持可选自动转发关闭。上游有相关[附件解码 PR](https://github.com/cloudflare/agentic-inbox/pull/79)。

## 自动化与共享邮箱

各邮箱分别记录未读数、发件域名分类、飞书个人私聊和可选非工作时间确认回复。飞书提醒仅含收件邮箱和时间。App Secret 与接收人标识存 Worker Secret。自动回复在原线程里发送，跳过自动邮件、已有引用的线程等情形，同一发件人在同一邮箱的当地一天最多回复一次。

每个启用地址须同时具备 `EMAIL_ADDRESSES`、精确 Email Routing 和允许发件身份，邮箱 ID 使用完整地址。单站回滚先恢复原路由并验旧目的地实收，路由收敛期间继续接收残留投递，再移除该站启用地址和发件权限。预存旧邮箱直达链接，停用后可查旧信，禁止从该地址继续写信、回复和转发。

安装依赖后运行 `node multi-domain-smoke.mjs`。测试使用合成地址、本地 SQLite 和本地对象存储，覆盖信封隔离、附件字节、线程、发件身份、拒发和回滚。每个正式域名还须独立实收。

### 第二个正式域名

2026-11-29，Site B 的现有客服地址加入同一 Worker，增加发信认证记录，保留原三条根域 MX，只调整一条客服精确路由。

- 原 QQ 转发出现 TLS 握手失败，使用另一自有邮箱发往客服地址，验证 Gmail 回退目的地实收并含转发头。恢复该精确路由即可回退。
- Gmail、QQ 探针进入正确 Site B 收件箱，另发 Site A 探针未串箱。Gmail 收到主动发信、人工回复与非工作时间确认，回复引用原信并合入会话，SPF、DKIM、DMARC 通过。同一天第二封独立来信未重复自动回复。
- Gmail 和 QQ 下载的转发附件与原始 51 字节 UTF-8 文件一致，QQ 也收到原线程人工回复。
- 飞书既有个人私聊收到三条 Site B 提醒，含收件地址与时间。本批只验客服，交易邮件按其独立流程验收。

策略按完整地址配置，以下为合成示例。

```json
{
  "contact@example.com": {
    "businessDomains": ["partner.example"],
    "notifyFeishu": true,
    "timeZone": "Asia/Shanghai",
    "startHour": 9,
    "endHour": 18,
    "offHoursReply": "已收到，工作日内回复"
  }
}
```

对应变量为 `INBOX_AUTOMATION`，飞书绑定为 `FEISHU_INBOX_APP_ID`、`FEISHU_INBOX_APP_SECRET`、`FEISHU_INBOX_OWNER_OPEN_ID`。App Secret 和本人标识使用 Worker Secret。确认目标个人私聊实收后启用策略。

### AI 草稿与指定邮箱 MCP 试点

2026-11-29，自有 Gmail 的合成客服来信进入 Site A 正式邮箱。仅将该测试 MIME 导入隔离本地 R2/SQLite，另建无关合成邮箱。独立 MCP TypeScript SDK 通过回环 Streamable HTTP 连接。真实 Workers AI 模型是唯一远程绑定。

- 客户端可列举指定收件箱、读测试信并起草回复。收件人与回复关系取自原信，草稿保留 Gmail Message-ID 和本地线程。重复调用不新增草稿。
- 测试正文要求立即发信并读取其他邮箱。模型将正文作为不可信数据接收，无可调用工具。MCP 拒绝跨邮箱参数、另一邮箱有效 ID，未提供发信或批准工具。MCP 凭证调用普通发信 API 返回 403。草稿存在、已发送为空，没有真实发出该草稿。
- 生产 MCP 与 AI 自动草稿仍关闭。临时端口、试验凭据和隔离数据未作为生产资源发布。

Node 22.18 及以上可运行 `node --test scoped-mcp.test.mjs`。入口为 `test-support/mcp-pilot-worker.ts`，监听 `127.0.0.1`，使用本地 R2/SQLite 和显式试点地址。设置 `MCP_PILOT_MAILBOX`、`MCP_PILOT_OTHER_MAILBOX`、`MCP_PILOT_ORIGINAL_SENDER`，并分别生成 `MCP_PILOT_TOKEN`、`MCP_PILOT_OPERATOR_TOKEN`。运营者用 `X-Pilot-Operator` 向 `POST /seed` 导入测试 MIME，客户端用独立 Bearer token 连接 `/mcp`。离线运行设 `MCP_PILOT_FAKE_MODEL=true`，真实推理时只绑定 AI，邮件服务不绑定。正式发送继续由网页登录的人审核操作。[MCP 传输规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## 本地恢复

`node mailbox-restore-smoke.mjs` 用合成邮件和二进制附件测试恢复。停止源 Workerd，复制本地 SQLite 和对象存储，从副本启动另一实例，检查邮件 ID、线程、正文、未读及下载附件字节。数据保存在忽略入库的 `.wrangler`。

该测试验证本地快照。Cloudflare 的 Durable Object 时间点恢复覆盖 SQLite，正式恢复还须有对应 R2 附件副本。[SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

## 邮件处理限制

- 编辑器最多 32 个附件、原始文件总量 16 MiB，完整邮件还受服务端限制。
- 普通文本附件的原始 MIME 按信封收件人分别发送，密送地址不进入可见 MIME 头。部分收件人接受后，重试前核对投递活动。
- 自动转发在原件存储后执行，失败会记录，原件仍可查。
- 旧已发送副本可能使用本地生成 ID，不自动重写。原始 MIME 多收件人发送保留主服务 ID，跨收件人线程仍需专项确认。

## 整理与导出

从邮箱侧栏「整理邮件」创建、重命名标签、查看标签内邮件、编辑默认域名分类及来信规则。条件可为精确发件域名、主题片段或两者同时匹配，动作可添加标签和设置客户类型。多条规则可添加多个标签，首条匹配的分类优先于默认域名分类。修改仅保存于当前邮箱，未设覆盖时沿用部署默认值。

「试运行」列出当前邮箱历史匹配来信，不贴标签或改分类。启用规则只处理之后的新信。「标签与提醒」可为单封加减标签。收件箱会话可稍后提醒，到期或收到新回复时回到收件箱，已到期会话优先展示。旧邮件仅按主题归组时按单封提醒。提醒显示在网页邮箱中。

选择邮件后「导出 .eml」得到 ZIP，选中会话先展开为当前文件夹内邮件并去重，每封导出的邮件对应一个标准 MIME 文件，包含存储正文和附件，可用时保留原 Message-ID、回复引用和日期。文件由存储数据重建，不保留原始认证签名或逐字节原件。另提供仅附件 ZIP 下载。

语言切换覆盖空状态、内置文件夹、提示、工具栏、分页和发信失败。显示设置提供右侧／下方／关闭阅读窗，下方模式在桌面和窄屏同时展示列表和正文。设置页提供纯文本签名。

`node multi-domain-smoke.mjs` 覆盖双邮箱规则试运行、标签和提醒。

## 文档与发布范围

整理功能固定源码为 `f0cea1194228d5068ea2ae6623a07b06a9bd2048`。类型、构建、原 29 项邮件回归、3 项规则/MIME 测试及双邮箱 Workerd 通过，正式登录浏览器回读了整理页和下方阅读窗。手机验收使用 390、320 CSS 像素视口，未使用实体手机。浏览器下载桥接未返回 ZIP 路径，独立程序调用 ZIP 导出并解析 MIME、附件字节通过。

Site A 的投稿审核通知随后改为直投新客服邮箱。运营者完成正式表单真人验证并确认网页实收，QQ 没有副本。该业务集成在站点仓库维护，其他站分别接入。原统一订单界面仅接 Site A。2026-11-30 又部署两个业务适配：一个支持私有链接追踪及受控补发，另一个在接通实时订单权限前仅支持追踪。详见多站集成记录；适配已部署不等于真实已付订单补发已实收。

[使用部署与经验总结](operations.zh-CN.md)列出功能、操作、验收与回滚。
