# 交接通知：backlog.yaml 拆分后的 website 改动（2026-12-24）

来自 ai-video-factory 仓库的设计变更通知。完整设计见
`~/workspace/ai-video-factory/docs/plans/2026-12-24-backlog-open-archive-design.md`。

**状态（2026-12-24）：factory 侧已实现，本地导出已拆分（`backlog.yaml` 24 条 open，
`backlog-archive.yaml` 259 条 terminal）。远端 `/api/v1/backlog` 仍保留全量 283 条，等 website
`/videos` 切换后再推送 open-only；请按 §上线顺序先部署 website。**

## 变更内容

ai-video-factory 将把 `backlog.yaml` 改为**只包含未完成条目**：

| 文件                                  | 内容                                   | 状态           | 现状（2026-12-24） |
| ------------------------------------- | -------------------------------------- | -------------- | ------------------ |
| `backlog.yaml`                        | 未完成：`proposed`、`idea`、`drafting` | 活跃队列       | 24 条              |
| `backlog-archive.yaml`                | 已完成/终结：`drafted`、`dropped`      | 归档           | 259 条             |
| `data/factory.db` / D1 factory mirror | 全部状态                               | 唯一真源，不变 | 283 条             |

`GET /api/v1/backlog` 的路径、鉴权和 YAML schema (`backlog/1`) 都不变，只是内容变为 open-only。
归档文件会额外推到 data-api 的 assets 命名空间：`GET /api/v1/assets/backlog-archive.yaml`。
`GET /api/v1/factory/ideas` mirror 不变（仍返回全部 283 条，含 links），不需要改 data-api worker。

## 对 website 的影响

1. **`/videos` 会坏（必须改）**：`src/pages/videos.js` 目前
   `dataApiFetch("backlog", { parse: "text" })` 后由 `parseBacklog` + `buildGallery` 生成画廊。
   拆分后 `backlog` 里只剩 24 条未完成条目（基本没有 `links`），画廊会变空。
2. **admin `BacklogTab` 不受影响**：它已经读 `factory/ideas` mirror；数据仍含全部状态。
   建议把筛选语义写清：open = `proposed|idea|drafting`，archive = `drafted|dropped`。
3. **data-api `/backlog` 静态查看器**：只显示 open backlog。需要加标题/说明“当前活跃队列”，
   或增加归档入口；不是阻塞项。

## 必须的改动（推荐方案）

把 `/videos` 的数据源从 `GET /api/v1/backlog` 切到 `GET /api/v1/factory/ideas`：

- 服务端 `getServerSideProps` 直接 `dataApiFetch("factory/ideas")`（与 admin 共用服务端 token；
  不要放前端）。
- 每行的 `payload` 是完整 idea JSON（含 `links`、`publish`、`duration`、`content` 等），
  `row.links` 另带 `{ lane, url, platform }`；用现有 `toIdeaCard` 的思路映射即可。
- 画廊过滤条件保持“有至少一个平台链接”；`drafted`/`dropped` 状态都可出现（无 links 的 dropped
  会被自然过滤）。`buildGallery` 如要沿用，把 `idea.links` 的对象形状适配成 mirror 的数组形状。
- 这样 `/videos` 不再依赖 `backlog.yaml` / `backlogParser`；若 `backlogParser.js` 没有其他
  调用方，可一并删除及其测试。

备选方案（最小改动，不推荐）：`/videos` 同时取 `backlog` 与
`assets/backlog-archive.yaml` 两个 YAML，拼接后交给现有 `parseBacklog`；缺点是继续在 website
里维护手写 YAML 解析器。

## 上线顺序（重要）

1. **website 先切 `/videos` 并部署**（当前 mirror 已有全量数据，可立即验证画廊非空）。
2. **ai-video-factory 再实施拆分**并重新生成两份文件、推送 `/backlog` 与
   `assets/backlog-archive.yaml`、`video db push` mirror。
3. 验证：`/videos` 画廊条目与拆分前一致；admin backlog tab 计数不变（283 条，其中 open 24 /
   archive 259）；`/backlog` 查看器只显示 24 条 open。

在 factory 切换前，请勿让 `/videos` 依赖“`backlog.yaml` 一定包含已完成条目”。
