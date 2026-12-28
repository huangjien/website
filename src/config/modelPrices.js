/**
 * Snapshot of ai-video-factory/config/model-prices.yaml (schema
 * model-prices/1) and ai-video-factory/config/llm.yaml.
 *
 * Generated from the YAML sources by ai-video-factory
 * (config/model-prices.yaml + config/llm.yaml); re-run the sync
 * script when the YAML changes (source_url fields are kept for
 * fidelity but not rendered).
 * Pricing semantics from the source: source ranking measured >
 * official > third-party; a missing price means "pending" and
 * consumers must treat it as unknown, never 0.
 */
export const modelPrices = {
  updated: "2026-12-28",
  budget: {
    monthlyUsd: 60,
    warnAt: 0.8,
  },
  plans: [
    {
      provider: "minimax",
      plan: "coding-plan",
      window: "5h rolling",
      weekly: "unlimited",
      covers: ["chat", "tts", "image"],
      quotaSource:
        "Token Plan API general bucket（fetchMiniMaxQuota 已实现）；2056 = 窗口耗尽，滚动恢复",
      note: "窗口内 chat/TTS/image 边际成本≈0，批量生产首选；5h 窗口耗尽时链内自动落到付费 provider，窗口滚动后回来",
    },
    {
      provider: "glm",
      plan: "coding-plus",
      window: "5h rolling",
      weekly: "limited",
      covers: ["chat"],
      quotaSource:
        "bigmodel.cn 监控 API /api/monitor/usage/quota/limit（`video credits` 已接）；控制台可人工核对",
      note: "周额度有限 → 留给调研/评审等小消耗角色，批量生成不要压在 GLM 上",
    },
    {
      provider: "cloudflare-workers-ai",
      plan: "workers-ai-free",
      window: "daily（00:00 UTC 重置）",
      weekly: "unlimited",
      covers: ["chat", "image", "tts"],
      quotaSource:
        "10k neurons/天免费；超出 $0.011/1k neurons（dash.cloudflare.com 面板）",
      note: "图像回退已从 flux-schnell 换成 minimax/h3-image（2026-12-07，token 计价，单张 neuron 折算未披露）；适合预览、草稿与 minimax 窗口耗尽时的溢出",
    },
    {
      provider: "openai",
      plan: "pay-as-you-go",
      window: "-",
      weekly: "unlimited",
      covers: ["chat", "image"],
      quotaSource: "无套餐，按量真金白银",
      note: "质量/速度赢家（flare 8.1s 高保真），但始终花钱 → 窗口内优先 minimax，窗口干涸或要求保真时用它",
    },
    {
      provider: "edge",
      plan: "free",
      window: "-",
      weekly: "unlimited",
      covers: ["tts"],
      quotaSource: "免费无额度",
      note: "TTS 永远的兜底",
    },
  ],
  prices: [
    {
      provider: "openai",
      model: "gpt-image-2.6-flare",
      capability: "image",
      quality: "low",
      unit: "per-image",
      price: 0.0203,
      currency: "usd",
      tier: 2,
      source: "measured",
      sourceUrl: "https://platform.openai.com/docs/pricing",
      verified: "2026-11-16",
      note: "622 output tokens @ low，实测 8.1s；medium $0.0357",
    },
    {
      provider: "minimax",
      model: "image-01",
      capability: "image",
      unit: "per-image",
      price: 0.0196,
      currency: "usd",
      tier: 1,
      plan: "minimax",
      source: "measured",
      sourceUrl: "https://platform.minimax.io/docs/pricing",
      verified: "2026-11-16",
      note: "实测；带参考图场景受 maxReferenceImages=1 限制",
    },
    {
      provider: "minimax-h3",
      model: "MiniMax-H3-Image",
      capability: "image",
      unit: "per-image",
      price: 0.0418,
      currency: "usd",
      tier: 1,
      source: "official",
      sourceUrl: "https://platform.minimax.io/docs/pricing/overview",
      verified: "2026-12-28",
      note: "官方 paygo：文生图 $0.0218（1K）/$0.0233（2K）；1 参考→2K $0.0266；3 参考→2K $0.0418（生产常态口径）；4K $0.0344。多角色场景的定妆参考主力（文章 pin 的 provider）",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "minimax/h3-image",
      capability: "image",
      unit: "per-image",
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/ai/models/minimax/h3-image/",
      plan: "cloudflare-workers-ai",
      price: 0.0418,
      currency: "usd",
      tier: 2,
      verified: "2026-12-28",
      note: "同一模型经 CF 计费，原价转发（input image $1.50 / input text $2.30 / output image $3.80 每 1M tokens）；2026-12-28 起让位 muse 作链尾配额兜底",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "meta/muse-image-2.0",
      capability: "image",
      unit: "per-image",
      price: 0.01,
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/ai/models/meta/muse-image-2.0/",
      verified: "2026-12-28",
      plan: "cloudflare-workers-ai",
      note: "Meta Muse Image 2：$0.01/张一口价（不随分辨率/参考数），1–10 参考编辑；scene_image/thumbnail/character_sheet 链尾的配额兜底（2026-12-28），MiniMax 家族先花。2026-12-28 操作者定档 T2：排序在 gpt-image-2.6-flare（按量保真位）之前",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/black-forest-labs/flux-2-klein-4b",
      capability: "image",
      unit: "per-image",
      price: 0.0027,
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "官方单价 $0.000059/input tile + $0.000287/output tile；按 1920×1080 约 8–12 output tile 估算 $0.0023–0.0034",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/leonardo/lucid-origin",
      capability: "image",
      unit: "per-image",
      price: 0.056,
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "官方 $0.006996/512² tile；1920×1080 ≈ 8 tile ≈ $0.056，比主力贵一个量级，仅留档",
    },
    {
      provider: "deepseek",
      model: "deepseek-flash",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      plan: "deepseek",
      source: "official",
      verified: "2026-12-20",
      note: "config/llm.yaml 的 chat.deepseek；单价待人工核实（api.deepseek.com，人民币计费）",
      pending: true,
    },
    {
      provider: "glm",
      model: "glm-5.4",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      plan: "glm",
      source: "official",
      verified: "2026-12-06",
      note: "config/llm.yaml 的 chat.glm；单价待人工核实（bigmodel.cn）",
      pending: true,
    },
    {
      provider: "openai",
      model: "gpt-6.2-sol",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 1,
      source: "official",
      verified: "2026-12-06",
      note: "config/llm.yaml 的 chat.openai；单价待人工核实",
      pending: true,
    },
    {
      provider: "gemini",
      model: "gemini-3.5-flash",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "config/llm.yaml 的 chat.gemini；单价待人工核实",
      pending: true,
    },
    {
      provider: "minimax",
      model: "MiniMax-M3",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 1,
      plan: "minimax",
      source: "official",
      verified: "2026-12-06",
      note: "config/llm.yaml 的 chat.minimax 与扩展/评审主力；走 Token Plan（2056 即配额尽），单价待人工核实",
      pending: true,
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/zai-org/glm-5.3-flash",
      capability: "chat",
      unit: "per-1k-tokens",
      price: 0.15,
      quality: "input",
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "input $0.15/M、cached $0.03/M、output $0.50/M；与我们会话同款模型经 Cloudflare 托管",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/openai/gpt-oss-120b",
      capability: "chat",
      unit: "per-1k-tokens",
      price: 0.35,
      quality: "input",
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "input $0.35/M、output $0.75/M",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      capability: "chat",
      unit: "per-1k-tokens",
      price: 0.293,
      quality: "input",
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "input $0.293/M、output $2.253/M",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/moonshotai/kimi-k2.6",
      capability: "chat",
      unit: "per-1k-tokens",
      price: 0.95,
      quality: "input",
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "input $0.95/M、output $4.00/M；需 Workers Paid 或 AI Gateway 预付",
    },
    {
      provider: "minimax",
      model: "speech-2.8-hd",
      capability: "tts",
      unit: "per-1k-chars",
      price: 0.1,
      currency: "usd",
      tier: 1,
      plan: "minimax",
      source: "official",
      sourceUrl: "https://platform.minimax.io/docs/pricing/overview",
      verified: "2026-12-28",
      note: "官方 paygo $100/1M 字符（HD 档，1 audio point/计费字符）；走 Token Plan，窗口内≈0",
    },
    {
      provider: "cloudflare-minimax",
      model: "minimax/speech-2.8-hd",
      capability: "tts",
      unit: "per-1k-chars",
      price: 0.1,
      currency: "usd",
      tier: 2,
      source: "official",
      verified: "2026-12-28",
      note: "同一模型经 CF 计费，原价转发 $100/1M 字符",
    },
    {
      provider: "gemini",
      model: "gemini-3.8-flash-tts",
      capability: "tts",
      unit: "per-minute",
      price: 0.0135,
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
      verified: "2026-12-24",
      note: "$9/M audio tokens（≈$0.00225/10s 音频 = $0.0135/分钟）+ $0.50/M 文本输入，2026-12-31 前；2027-01-01 起音频翻倍至 $18/M（$0.027/分钟），Batch 半价；有免费档（限速）",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/myshell-ai/melotts",
      capability: "tts",
      unit: "per-minute",
      price: 0.0002,
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "$0.0002/audio minute；音质待人工评估后再决定是否升档",
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/deepgram/aura-1",
      capability: "tts",
      unit: "per-1k-chars",
      price: 0.015,
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "$0.015/1k 字符输入；英文 TTS",
    },
    {
      provider: "edge",
      model: "zh-CN-YunjianNeural",
      capability: "tts",
      unit: "per-minute",
      price: 0,
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl:
        "https://learn.microsoft.com/azure/ai-services/speech-service/",
      verified: "2026-12-06",
      note: "免费；英文版全程在用；quality 不分档",
    },
    {
      provider: "gemini",
      model: "gemini-3.1-flash-image",
      capability: "image",
      unit: "per-image",
      tier: 3,
      source: "official",
      verified: "2026-12-06",
      note: "图片链的 gemini 条目；无参考图支持，单价待人工核实",
      pending: true,
    },
    {
      provider: "minimax",
      model: "MiniMax-Hailuo-2.3",
      capability: "video",
      unit: "per-video",
      price: 0.28,
      currency: "usd",
      tier: 1,
      source: "official",
      sourceUrl: "https://platform.minimax.io/docs/pricing/overview",
      verified: "2026-12-28",
      note: "官方 paygo：$0.28/768P 6s、$0.56/768P 10s，i2v 同档。make-footage 操作员专用（2026-12-11 成本令），auto 线不消费",
    },
    {
      provider: "minimax-h3",
      model: "MiniMax-H3",
      capability: "video",
      unit: "per-video",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "视频生成备选；单价待人工核实",
      pending: true,
    },
    {
      provider: "minimax-h3-lite",
      model: "MiniMax-H3-Lite",
      capability: "video",
      unit: "per-video",
      tier: 3,
      source: "official",
      verified: "2026-12-06",
      note: "经 Cloudflare AI Gateway 的 H3-Lite；单价待人工核实",
      pending: true,
    },
    {
      provider: "cloudflare-h3-lite",
      model: "minimax/h3-lite",
      capability: "video",
      unit: "per-video",
      tier: 3,
      source: "official",
      verified: "2026-12-06",
      note: "llm.yaml 的 video.cloudflare-h3-lite；单价待人工核实",
      pending: true,
    },
    {
      provider: "meta",
      model: "meta/muse-video-2.0",
      capability: "video",
      unit: "per-video",
      price: 0.48,
      currency: "usd",
      tier: 3,
      source: "official",
      sourceUrl: "https://dev.meta.ai/docs/pricing-rate-limits",
      verified: "2026-12-28",
      note: "Meta Model API 独占（不在 Cloudflare 目录）：$0.08/秒（文生视频 6s ≈ $0.48），带参考图/视频/音频生成，输出自带音轨；异步 job API（create→poll）。排序在 cf-h3-lite 之前（2026-12-28 操作者指定）；管线尚无 meta 视频 provider，接入待排",
    },
  ],
  llm: {
    roles: {
      research: {
        primary: "minimax",
        fallback: "deepseek",
      },
      translate: {
        primary: "minimax",
        fallback: "glm",
      },
      script: {
        primary: "minimax",
        fallback: "glm",
      },
      storyboard: {
        primary: "minimax",
        fallback: "glm",
      },
      visual: {
        primary: "minimax",
        fallback: "glm",
      },
      motion: {
        primary: "minimax",
        fallback: "glm",
      },
      review: {
        primary: "glm",
        fallback: "minimax",
      },
    },
    draft: {
      generatorPool: ["gemini", "glm", "deepseek"],
    },
    models: {
      chat: {
        glm: "glm-5.4",
        openai: "gpt-6.3-astra",
        gemini: "gemini-3.5-flash",
        minimax: "MiniMax-M3",
        deepseek: "deepseek-flash",
      },
      image: {
        minimax: "image-01",
        openai: "gpt-image-2.6-flare",
        "minimax-h3": "MiniMax-H3-Image",
        "cloudflare-minimax-h3": "minimax/h3-image",
        "cloudflare-muse": "meta/muse-image-2.0",
      },
      video: {
        "minimax-h3-lite": "MiniMax-H3-Lite",
        "cloudflare-h3-lite": "minimax/h3-lite",
        "minimax-h3": "MiniMax-H3",
        minimax: "MiniMax-Hailuo-2.3",
      },
      tts: {
        minimax: "speech-2.8-hd",
        gemini: "gemini-3.8-flash-tts",
        "cloudflare-minimax": "minimax/speech-2.8-hd",
        "cloudflare-melotts": "@cf/myshell-ai/melotts",
        "cloudflare-aura": "@cf/deepgram/aura-1",
      },
      sfx: {
        "cloudflare-elevenlabs": "elevenlabs/eleven-text-to-sound-v3",
      },
      decision: {},
    },
  },
};

const DAY_MS = 24 * 60 * 60 * 1000;
const CAPABILITY_ORDER = ["image", "chat", "tts", "video"];

/** Freshness bucket of a price entry's `verified` date vs the snapshot date. */
export const freshness = (entry) => {
  const days =
    (Date.parse(modelPrices.updated) - Date.parse(entry.verified)) / DAY_MS;
  if (days <= 30) return "ok";
  if (days <= 90) return "warn";
  return "bad";
};

/** Display order: capability groups, then tier, priced before pending. */
export const sortedPrices = [...modelPrices.prices].sort(
  (a, b) =>
    CAPABILITY_ORDER.indexOf(a.capability) -
      CAPABILITY_ORDER.indexOf(b.capability) ||
    a.tier - b.tier ||
    (a.pending ? 1 : 0) - (b.pending ? 1 : 0) ||
    (a.price ?? 0) - (b.price ?? 0),
);

const pendingCount = modelPrices.prices.filter((p) => p.pending).length;

export const priceStats = {
  total: modelPrices.prices.length,
  verified: modelPrices.prices.length - pendingCount,
  pending: pendingCount,
  stale: modelPrices.prices.filter((p) => !p.pending && freshness(p) !== "ok")
    .length,
};

/**
 * Role routes from llm.yaml: runs of consecutive roles sharing an
 * identical primary→fallback chat chain are merged into one route.
 */
export const roleRoutes = (() => {
  const runs = [];
  for (const role of Object.keys(modelPrices.llm.roles)) {
    const { primary, fallback } = modelPrices.llm.roles[role];
    const last = runs[runs.length - 1];
    if (last && last.primary === primary && last.fallback === fallback) {
      last.roles.push(role);
    } else {
      runs.push({ roles: [role], primary, fallback });
    }
  }
  return runs.map((run) => ({
    roles: run.roles,
    chain: [run.primary, run.fallback].map((provider) => ({
      provider,
      model: modelPrices.llm.models.chat[provider],
      plan: modelPrices.plans.find((p) => p.provider === provider) ?? null,
    })),
  }));
})();

/** TTS follows the configured sequence; other chains follow the price-table order. */
export const capabilityChains = CAPABILITY_ORDER.map((capability) => ({
  capability,
  steps: (capability === "tts" ? modelPrices.prices : sortedPrices).filter(
    (p) => p.capability === capability,
  ),
}));

/** Draft generator pool with each provider's chat model. */
export const draftPool = modelPrices.llm.draft.generatorPool.map(
  (provider) => ({
    provider,
    model: modelPrices.llm.models.chat[provider],
  }),
);

/** Decisions API models (priced separately from chat). */
export const decisionModels = Object.entries(
  modelPrices.llm.models.decision,
).map(([provider, model]) => ({ provider, model }));
