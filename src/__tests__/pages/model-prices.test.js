import { render, screen } from "@testing-library/react";
import ModelPrices from "../../pages/model-prices";
import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import {
  modelPrices,
  priceStats,
  roleRoutes,
  sortedPrices,
} from "../../config/modelPrices";

jest.mock("ahooks", () => ({
  useTitle: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: jest.fn(),
}));

describe("ModelPrices page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useTranslation.mockReturnValue({ t: (key) => key });
  });

  // Identify tables by their column headers — DOM order is a layout choice.
  const tableWithColumn = (container, column) =>
    Array.from(container.querySelectorAll("table")).find((table) =>
      Array.from(table.querySelectorAll("th")).some(
        (th) => th.textContent === `prices.${column}`,
      ),
    );

  it("sets the page title", () => {
    render(<ModelPrices />);
    expect(useTitle).toHaveBeenCalledWith("prices.title");
  });

  it("renders one row per price entry", () => {
    const { container } = render(<ModelPrices />);
    const priceTable = tableWithColumn(container, "colCapability");

    const priceRows = priceTable.querySelectorAll("tbody tr");
    expect(priceRows).toHaveLength(sortedPrices.length);
    expect(sortedPrices).toHaveLength(priceStats.total);

    // First row is the image T1 anchor from the source table
    expect(priceRows[0]).toHaveTextContent("image-01");
  });

  it("keeps the price table at the bottom of the page", () => {
    const { container } = render(<ModelPrices />);
    const tables = container.querySelectorAll("table");
    expect(tables[tables.length - 1]).toBe(
      tableWithColumn(container, "colCapability"),
    );
  });

  it("renders plan windows with a route step per price entry", () => {
    const { container } = render(<ModelPrices />);
    const plansTable = tableWithColumn(container, "colPlan");
    expect(plansTable.querySelectorAll("tbody tr")).toHaveLength(
      modelPrices.plans.length,
    );

    // capability chains cover every price exactly once
    const steps = container.querySelectorAll(".hp-route-step");
    expect(steps).toHaveLength(sortedPrices.length);
    expect(container.textContent).toContain("×4");

    // one route row per merged role run plus draft pool and decisions
    expect(container.querySelectorAll(".hp-route-row")).toHaveLength(
      roleRoutes.length + 2,
    );
  });

  it("renders the summary stats", () => {
    render(<ModelPrices />);
    expect(screen.getByText(String(priceStats.total))).toBeInTheDocument();
    expect(
      screen.getByText(`$${modelPrices.budget.monthlyUsd}`),
    ).toBeInTheDocument();
  });

  it("flags pending prices instead of showing a 0 price", () => {
    const { container } = render(<ModelPrices />);
    const pending = container.querySelectorAll(".hp-pending");
    expect(pending.length).toBeGreaterThan(0);
    expect(container.textContent).toContain("prices.pending");
  });
});
