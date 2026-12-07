/**
 * Snapshot of ai-video-factory/config/model-prices.yaml (schema
 * model-prices/1) and ai-video-factory/config/llm.yaml.
 *
 * Hand-synced from the YAML sources; re-sync this file when the YAML
 * changes (source_url fields are kept for fidelity but not rendered).
 * Pricing semantics from the source: source ranking measured >
 * official > third-party; a missing price means "pending" and
 * consumers must treat it as unknown, never 0.
 */
export const modelPrices = {
  updated: "2026-12-06",
  budget: { monthlyUsd: 60, warnAt: 0.8 },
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
      quotaSource: "bigmodel.cn 控制台人工查看（无用量 API）",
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
      note: "≈ flux-1-schnell 29 张/天免费（约 346 neurons/张@1080p@4steps）；适合预览、草稿与 minimax 窗口耗尽时的溢出",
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
      tier: 3,
      source: "official",
      verified: "2026-12-06",
      note: "≈ image-01 的 1.6–2×（代码注释），精确单价待人工核实",
      pending: true,
    },
    {
      provider: "cloudflare-workers-ai",
      model: "@cf/black-forest-labs/flux-1-schnell",
      capability: "image",
      unit: "per-image",
      price: 0.0038,
      currency: "usd",
      tier: 2,
      source: "official",
      sourceUrl:
        "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      verified: "2026-12-06",
      plan: "cloudflare-workers-ai",
      note: "官方单价 $0.0000528/512² tile + $0.0001056/step；按 1920×1080 @4 steps 约 8–12 tile 估算 $0.0038–0.0057。每日免费 10k neurons",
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
      unit: "per-minute",
      tier: 1,
      plan: "minimax",
      source: "official",
      verified: "2026-12-06",
      note: "中文旁白/角色配音主力；走 Token Plan，单价待人工核实",
      pending: true,
    },
    {
      provider: "cloudflare-minimax",
      model: "minimax/speech-2.8-hd",
      capability: "tts",
      unit: "per-minute",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "经 Cloudflare AI Gateway 的 MiniMax TTS；单价待人工核实",
      pending: true,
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
      provider: "openai",
      model: "gpt-6-luna",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "llm.yaml 的 decision.openai；单价待人工核实",
      pending: true,
    },
    {
      provider: "google",
      model: "gemini-decision-1",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "llm.yaml 的 decision.google（Decisions API 计价单位不同）；单价待人工核实",
      pending: true,
    },
    {
      provider: "minimax",
      model: "MiniMax-M3.1-Flash",
      capability: "chat",
      unit: "per-1k-tokens",
      tier: 2,
      source: "official",
      verified: "2026-12-06",
      note: "llm.yaml 的 decision.minimax；走 Token Plan，单价待人工核实",
      pending: true,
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
      tier: 1,
      source: "official",
      verified: "2026-12-06",
      note: "视频生成主力；单价待人工核实",
      pending: true,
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
  ],
  llm: {
    roles: {
      research: { primary: "glm", fallback: "minimax" },
      script: { primary: "minimax", fallback: "glm" },
      storyboard: { primary: "minimax", fallback: "glm" },
      visual: { primary: "minimax", fallback: "glm" },
      motion: { primary: "minimax", fallback: "glm" },
      review: { primary: "glm", fallback: "minimax" },
    },
    draft: { generatorPool: ["openai", "gemini", "glm"] },
    models: {
      chat: {
        glm: "glm-5.4",
        openai: "gpt-6.2-sol",
        gemini: "gemini-3.5-flash",
        minimax: "MiniMax-M3",
      },
      decision: {
        openai: "gpt-6-luna",
        google: "gemini-decision-1",
        minimax: "MiniMax-M3.1-Flash",
      },
      image: {
        minimax: "image-01",
        "minimax-h3": "MiniMax-H3-Image",
        openai: "gpt-image-2.6-flare",
        gemini: "gemini-3.1-flash-image",
      },
      video: {
        minimax: "MiniMax-Hailuo-2.3",
        "minimax-h3-lite": "MiniMax-H3-Lite",
        "cloudflare-h3-lite": "minimax/h3-lite",
        "minimax-h3": "MiniMax-H3",
      },
      tts: {
        minimax: "speech-2.8-hd",
        "cloudflare-minimax": "minimax/speech-2.8-hd",
      },
    },
  },
};

const DAY_MS = 24 * 60 * 60 * 1000;
const CAPABILITY_ORDER = ["image", "chat", "tts", "video"];

/** Freshness bucket of a price entry's `verified` date vs the snapshot date. */
export const freshness = (entry) => {
  const days = Math.round(
    (Date.parse(modelPrices.updated) - Date.parse(entry.verified)) / DAY_MS,
  );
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

const updatedMs = Date.parse(modelPrices.updated);
const pendingCount = modelPrices.prices.filter((p) => p.pending).length;

export const priceStats = {
  total: modelPrices.prices.length,
  verified: modelPrices.prices.length - pendingCount,
  pending: pendingCount,
  stale: modelPrices.prices.filter(
    (p) => !p.pending && (updatedMs - Date.parse(p.verified)) / DAY_MS > 30,
  ).length,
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
