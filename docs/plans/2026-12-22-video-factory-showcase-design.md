# Video Factory 展示页:`/videos`(2026-12-22 设计)

Status: **Design — ready to implement**。本文档由 ai-video-factory 仓库侧撰写;实现由 website 仓库负责。数据侧已全部就绪并验证(2026-12-22 同步 20 个文件到 data-api),实现方不需要改 data-api worker。

## 1. 背景与目标

AI Video Factory 是一个 AI 视频生产流水线(成片发布到 YouTube / Bilibili / 微信视频号),每周一次 `video analytics` 拉取三平台观看数据并产出快照 JSON + 叙事报告。这些数据已在 2026-12-22 全量同步到 data-api 的 `assets/analytics/` 命名空间。

目标:在个人网站新增公开页 `/videos`:

1. **成片画廊** —— 已发布作品的卡片墙,带三平台观看链接。
2. **观看分析仪表** —— 最新快照的平台 KPI、Top 片、赛道结论。
3. **周报全文** —— 最新一期叙事报告(markdown 渲染)。

受众:公开访客。语言:zh 为主(en key 同步提供,仓库有 `check-i18n-parity` 门禁)。

## 2. 数据契约(全部已部署验证,零 worker 改动)

所有请求走现有 `src/lib/dataApiClient.js` 的 `dataApiFetch(path, { token })`——**只在服务端**(getServerSideProps / API 路由)调用,`DATA_API_TOKEN` 走环境变量;部署在 Cloudflare Workers 上时自动用 DATA_API service binding(该文件已实现),绝不出现在 client bundle。匿名读是 401,这是 worker 现状,不要试图前端直连。

base URL:`https://data.huangjien.com/api/v1/`(env `DATA_API_BASE_URL` 可覆盖)。

| 端点                                    | 返回              | 用途                     |
| --------------------------------------- | ----------------- | ------------------------ |
| `GET assets/analytics/index.json`       | 清单(见下)        | 发现可用快照与最新期     |
| `GET assets/analytics/{date}-data.json` | 全量快照          | KPI / Top 片 / 趋势      |
| `GET assets/analytics/{date}-report.md` | 周报 markdown     | 报告全文渲染             |
| `GET backlog`                           | backlog.yaml 文本 | 成片目录(标题/链接/回执) |

### 2.1 `analytics-index/1`(清单)

```json
{
  "schema": "analytics-index/1",
  "updated": "2026-12-21",
  "snapshots": [
    { "date": "2026-11-25", "path": "assets/analytics/2026-11-25-data.json" }
  ],
  "reports": [
    { "date": "2026-12-21", "path": "assets/analytics/2026-12-21-report.md" }
  ],
  "latest": {
    "date": "2026-12-21",
    "path": "assets/analytics/2026-12-21-data.json"
  }
}
```

snapshots 现有 8 期(2026-11-25 → 2026-12-21,每周一期);reports 11 期(最早 2026-11-03,格式较旧,渲染时按 markdown 处理即可)。

### 2.2 `channel-analytics/1`(快照)

```json
{
  "schema": "channel-analytics/1",
  "generatedAt": "2026-12-21T22:15:02.541Z",
  "rows": [
    {
      "platform": "youtube",
      "id": "oqZZc7VdTRM",
      "title": "…#Shorts",
      "durationSec": 162,
      "publishedAt": "2026-12-21",
      "views": 0,
      "likes": 0,
      "comments": 0,
      "retentionPct": 0
    }
  ],
  "notes": ["微信视频号采用作品列表累计播放和互动计数。该接口未提供完播率。"]
}
```

- `platform` 值域:`youtube` | `bilibili` | `wechat`(2026-12-21 期:432 / 100 / 222 行,合计 754)。
- `id`:平台原生 id。YouTube id 可直接拼缩略图 `https://i.ytimg.com/vi/{id}/hqdefault.jpg`(bilibili/wechat 无此便利,卡片不强求缩略图)。
- `retentionPct`:仅 youtube 有(0-100);wechat 恒缺(见 notes),聚合完播率时只算 youtube。
- 同一部片会以多行出现(横屏 + Shorts + 语言版本各一行),标题含 `#Shorts`/`竖屏版` 字样,聚合时按需去重或分组。
- `views` 是**累计播放**,跨周不可加总;周增量要用相邻两期快照相减。

### 2.3 `backlog`(成片目录)

`GET backlog` 返回 YAML 文本,用现有 `src/lib/backlogParser.js` 解析。与画廊相关的字段:

```yaml
ideas:
  - id: 2026-12-22-不拿武器的军官-谁守住军队的命脉
    topic: 不拿武器的军官:谁守住军队的命脉?
    status: drafted # 只有进入过生产的条目才有以下字段
    duration: 240
    links: # 有 links = 已发布;画廊只收这些
      yt-zh: https://youtu.be/…
      bili-zh: https://www.bilibili.com/video/…
      wechat-zh: https://weixin.qq.com/sph/…
    progress: { draft-zh: …, make-zh: …, publish-yt-zh: … }
    publish: { yt-zh: { …, private: true } }
    content: 一句话梗概
```

注意:`backlog.yaml` 是 factory 数据库的导出物(见 `2026-12-14-factory-db-admin-tabs-design.md`),读取没问题,但不要把"写回 YAML"设计进本页。

### 2.4 缓存与频率

analytics 每周一更新一次。页面用 `getServerSideProps` + `s-maxage=3600, stale-while-revalidate=86400`(或 ISR 3600s),不要每次请求都打 data-api。报告 md 用 `markdown-utils` 渲染。

## 3. 页面设计(`/videos`)

单一路由 `src/pages/videos.js`(Pages Router,与 `model-prices.js` 同级同模式)。

```
┌────────────────────────────────────────────┐
│ A. 头部:频道名 + 最新快照日期               │
│    三平台合计播放(大数字 KPI 行)           │
├────────────────────────────────────────────┤
│ B. 平台卡片行:YouTube / Bilibili / 视频号   │
│    各:累计播放、作品数、互动率、完播率(yt) │
├────────────────────────────────────────────┤
│ C. 成片画廊(backlog links 驱动)            │
│    卡片:标题 / 梗概 / 平台徽章链接 / 时长   │
│    YouTube 卡片带 i.ytimg.com 缩略图        │
│    默认按最近发布排序;无缩略图用纯色纸底    │
├────────────────────────────────────────────┤
│ D. Top 片表格(最新快照,播放/天前 10)      │
├────────────────────────────────────────────┤
│ E. 周报全文(最新 report.md,默认折叠)      │
└────────────────────────────────────────────┘
```

- **视觉**:延续站内暗/亮主题(next-themes 已有);亮色用纸感米白底 + 墨色文字 + 一个暖橙强调色(频道视觉是 dusk-warm 水墨风);卡片圆角小、阴影浅、无重装饰。Tailwind,不引新 UI 库。
- **i18n**:全部文案走 `react-i18next`,key 前缀 `videos.*`;zh 与 en 都要补(`check-i18n-parity.mjs` 会卡)。
- **播放/天**:总量 ÷ 发布距今天数,≥3 天才计入(与 factory 周报口径一致,`title` 含 `#Shorts` 的行单独一组,不混排)。
- **数字格式**:千分位;完播率只对 youtube 显示;wechat 行注明"累计播放"。

## 4. 实现要点

| 文件                                 | 内容                                       |
| ------------------------------------ | ------------------------------------------ |
| `src/pages/videos.js`                | 页面组件(getServerSideProps 取数)          |
| `src/lib/videosStats.js`             | 纯函数聚合:平台 KPI、Top 片、周增量;可单测 |
| `src/lib/dataApiClient.js`           | 复用,不改                                  |
| `src/lib/backlogParser.js`           | 复用,不改                                  |
| `public/locales/{zh,en}/videos.json` | i18n key                                   |

- 取数失败(如 data-api 不可达)时页面降级:头部显示"数据暂不可用"+ 仍渲染画廊(backlog 失败则整页 502 → 静态兜底文案)。
- 不新增依赖;markdown 渲染用 `markdown-utils` 现成能力。
- Token 只出现在服务端;写一条 grep 断言(client 代码不得含 `DATA_API_TOKEN`),与工厂仓库的同类测试呼应。

## 5. 非目标

- 不做播放器(卡片外链到平台)。
- 不做后台编辑、不做登录门(公开页)。
- 不做实时刷新(周更数据,1h 页缓存足够)。
- 不改 data-api worker(analytics 前缀已用 `assets/` 命名空间解决)。

## 6. 验收标准

1. `/videos` 无登录可访问,三平台合计播放与最新周报数字一致(±1,四舍五入)。
2. 画廊卡片数量 = backlog 中带 `links` 的条目数;每个链接可跳转。
3. Client bundle 中无 `DATA_API_TOKEN`(grep 断言过)。
4. 暗色模式与 zh/en 切换无破版;i18n parity 检查通过。
5. Lighthouse(性能/可访问性)≥ 90,符合仓库 `perf-budgets.json`。

## 7. 里程碑

| 里程碑 | 内容                                 | 验收                    |
| ------ | ------------------------------------ | ----------------------- |
| M1     | `videosStats.js` 聚合层 + 快照取数   | 单测过,聚合数与手算一致 |
| M2     | 画廊(B 区 + C 区)                    | 卡片与链接正确          |
| M3     | KPI 行 + Top 片 + 周报渲染(A/D/E 区) | 数字与周报一致          |
| M4     | 趋势周增量(用 snapshots 系列,可选)   | 相邻快照相减正确        |

## 8. 数据侧维护(factory 仓库责任,本仓库无需关心)

- 每周一 `video analytics` 后,把 `docs/analytics/*` 推到 `assets/analytics/`(2026-12-22 已用 `syncFileToCloudflare` 一次性完成;后续可并入 `video backlog sync` 的收尾步骤)。
- `index.json` 由同步脚本重写:新快照落库后把 `latest` 指过去即可,页面无需改代码。
