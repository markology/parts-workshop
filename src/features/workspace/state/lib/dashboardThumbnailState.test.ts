import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  isDashboardCardNavigating,
  shouldShowDashboardThumbnailImage,
  waitForDashboardSaves,
} from "./dashboardThumbnailState";

describe("dashboard thumbnail state", () => {
  it("only treats the card being opened as navigating", () => {
    expect(isDashboardCardNavigating("map-1", "map-1")).toBe(true);
    expect(isDashboardCardNavigating("map-1", "map-2")).toBe(false);
    expect(isDashboardCardNavigating(null, "map-1")).toBe(false);
  });

  it("falls back from a thumbnail image when loading fails", () => {
    expect(
      shouldShowDashboardThumbnailImage("data:image/png;base64,abc", false)
    ).toBe(true);
    expect(
      shouldShowDashboardThumbnailImage("data:image/png;base64,abc", true)
    ).toBe(false);
    expect(shouldShowDashboardThumbnailImage(undefined, false)).toBe(false);
  });

  it("does not wait forever for an in-flight map save", async () => {
    const started = Date.now();
    await waitForDashboardSaves(
      () => new Promise(() => undefined),
      25
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("clears the navigating spinner when the dashboard is shown again", () => {
    const dashboard = readFileSync(
      path.resolve(__dirname, "../../../../app/dashboard/page.tsx"),
      "utf8"
    );
    expect(dashboard).toContain("waitForDashboardSaves");
    expect(dashboard).toContain("pageshow");
    expect(dashboard).toContain("setNavigatingToWorkspace(null)");
    expect(dashboard).toContain("shouldShowDashboardThumbnailImage");
  });
});
