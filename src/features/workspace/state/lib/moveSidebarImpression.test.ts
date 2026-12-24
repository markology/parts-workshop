import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  canvasNodeFromSidebarImpression,
  impressionIdLocations,
} from "./moveSidebarImpression";
import { WorkshopNode } from "@/features/workspace/types/Nodes";
import { createEmptyImpressionGroups } from "@/features/workspace/state/stores/useWorkingStore";

const IMPRESSION = {
  id: "impression-keep-id",
  type: "emotion" as const,
  label: "tight chest",
};

describe("moving a sidebar impression keeps its journal id", () => {
  it("uses the original impression id on the canvas and on a part", () => {
    const onCanvas = canvasNodeFromSidebarImpression(
      IMPRESSION,
      { x: 10, y: 20 },
      null
    );
    const onPart = canvasNodeFromSidebarImpression(
      IMPRESSION,
      { x: 30, y: 40 },
      "part-a"
    );

    expect(onCanvas.id).toBe(IMPRESSION.id);
    expect(onPart.id).toBe(IMPRESSION.id);
  });

  it("does not leave the same impression id in the sidebar and on the canvas", () => {
    const sidebar = createEmptyImpressionGroups();
    sidebar.emotion[IMPRESSION.id] = IMPRESSION;

    const node = canvasNodeFromSidebarImpression(
      IMPRESSION,
      { x: 10, y: 20 },
      null
    );
    const nodes = [node as WorkshopNode];
    const sidebarAfterDrop = createEmptyImpressionGroups();

    expect(impressionIdLocations(IMPRESSION.id, [], sidebar)).toEqual([
      "sidebar",
    ]);
    expect(
      impressionIdLocations(IMPRESSION.id, nodes, sidebarAfterDrop)
    ).toEqual(["canvas"]);
    expect(impressionIdLocations(IMPRESSION.id, nodes, sidebar)).toEqual([
      "sidebar",
      "canvas",
    ]);
  });

  it("keeps the original id on the other move paths", () => {
    const flow = readFileSync(
      path.resolve(__dirname, "../useFlowNodes.ts"),
      "utf8"
    );
    const partPanel = readFileSync(
      path.resolve(
        __dirname,
        "../../components/SideBar/PartDetailPanel.tsx"
      ),
      "utf8"
    );
    const impressionNode = readFileSync(
      path.resolve(__dirname, "../../components/Nodes/ImpressionNode.tsx"),
      "utf8"
    );
    const sidebar = readFileSync(
      path.resolve(
        __dirname,
        "../../components/SideBar/Impressions/ImpressionSidebar.tsx"
      ),
      "utf8"
    );

    expect(flow).toContain("canvasNodeFromSidebarImpression");
    expect(flow).not.toMatch(/id:\s*uuidv4\(\)/);
    expect(partPanel).toContain("id: impressionData.id");
    expect(impressionNode).toContain("id,");
    expect(sidebar).toContain("id: parsed.id");
  });
});
