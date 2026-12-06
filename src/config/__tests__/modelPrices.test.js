import {
  freshness,
  modelPrices,
  priceStats,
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
});
