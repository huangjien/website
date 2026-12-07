import {
  capabilityChains,
  decisionModels,
  draftPool,
  freshness,
  modelPrices,
  priceStats,
  roleRoutes,
  sortedPrices,
} from "../modelPrices";

describe("modelPrices snapshot", () => {
  it("matches the source table counts", () => {
    expect(priceStats).toEqual({
      total: 27,
      verified: 12,
      pending: 15,
      stale: 0,
    });
  });

  it("keeps every tier within 1..3 and capabilities known", () => {
    for (const entry of modelPrices.prices) {
      expect(entry.tier).toBeGreaterThanOrEqual(1);
      expect(entry.tier).toBeLessThanOrEqual(3);
      expect(["image", "chat", "tts", "video"]).toContain(entry.capability);
    }
  });

  it("references only known plans in prices", () => {
    const providers = new Set(modelPrices.plans.map((p) => p.provider));
    for (const entry of modelPrices.prices) {
      if (entry.plan) {
        expect(providers.has(entry.plan)).toBe(true);
      }
    }
  });

  it("sorts by capability, tier, then priced before pending", () => {
    expect(sortedPrices).toHaveLength(modelPrices.prices.length);
    expect(sortedPrices[0]).toMatchObject({
      model: "image-01",
      tier: 1,
    });

    for (let i = 1; i < sortedPrices.length; i += 1) {
      const prev = sortedPrices[i - 1];
      const curr = sortedPrices[i];
      if (prev.capability === curr.capability && prev.tier === curr.tier) {
        if (!curr.pending) {
          // a priced entry never sorts below a pending one in its group
          expect(prev.pending).toBeFalsy();
          if (!prev.pending) {
            expect(prev.price).toBeLessThanOrEqual(curr.price);
          }
        }
      }
    }
  });

  it("marks snapshot-fresh entries green", () => {
    for (const entry of modelPrices.prices) {
      expect(freshness(entry)).toBe("ok");
    }
  });

  it("merges consecutive roles with identical chains", () => {
    expect(roleRoutes.map((r) => r.roles)).toEqual([
      ["research"],
      ["script", "storyboard", "visual", "motion"],
      ["review"],
    ]);
    for (const route of roleRoutes) {
      expect(route.chain).toHaveLength(2);
      for (const node of route.chain) {
        expect(node.model).toBe(modelPrices.llm.models.chat[node.provider]);
        expect(node.plan).toBe(
          modelPrices.plans.find((p) => p.provider === node.provider) ?? null,
        );
      }
    }
  });

  it("groups every price into one capability chain", () => {
    expect(capabilityChains.map((c) => c.capability)).toEqual([
      "image",
      "chat",
      "tts",
      "video",
    ]);
    const total = capabilityChains.reduce((sum, c) => sum + c.steps.length, 0);
    expect(total).toBe(sortedPrices.length);
    // Each chain contains exactly the entries for that capability.
    for (const { capability, steps } of capabilityChains) {
      expect(steps).toEqual(
        (capability === "tts" ? modelPrices.prices : sortedPrices).filter(
          (p) => p.capability === capability,
        ),
      );
    }
  });

  it("puts Edge last in the displayed TTS fallback sequence", () => {
    const { steps } = capabilityChains.find(
      ({ capability }) => capability === "tts",
    );
    expect(steps.map(({ model }) => model)).toEqual([
      "speech-2.8-hd",
      "minimax/speech-2.8-hd",
      "@cf/myshell-ai/melotts",
      "@cf/deepgram/aura-1",
      "zh-CN-YunjianNeural",
    ]);
  });

  it("resolves draft pool and decision models to chat ids", () => {
    expect(draftPool).toHaveLength(modelPrices.llm.draft.generatorPool.length);
    for (const node of draftPool) {
      expect(node.model).toBe(modelPrices.llm.models.chat[node.provider]);
    }
    expect(decisionModels.map((n) => n.provider)).toEqual([
      "openai",
      "google",
      "minimax",
    ]);
  });
});
