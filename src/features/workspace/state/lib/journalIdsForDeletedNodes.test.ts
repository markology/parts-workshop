import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { journalIdsForDeletedNodes } from "./journalIdsForDeletedNodes";
import { WorkshopNode } from "@/features/workspace/types/Nodes";

const partNode = {
  id: "part-delete-me",
  type: "part",
  position: { x: 0, y: 0 },
  data: {
    type: "partData",
    label: "Critic",
    name: "Critic",
    partType: "manager",
    needs: [],
    fears: [],
    insights: [],
    Emotions: [{ id: "nested-emotion", type: "emotion", data: { label: "tight" }, position: { x: 0, y: 0 } }],
    Thoughts: [],
    Sensations: [],
    Behaviors: [],
    Others: [],
    customImpressionBuckets: {
      custom: [{ id: "nested-custom", type: "emotion", data: { label: "custom" }, position: { x: 0, y: 0 } }],
    },
  },
} as unknown as WorkshopNode;

describe("keyboard delete journal cleanup", () => {
  it("includes the deleted node and impressions nested in a part", () => {
    expect(journalIdsForDeletedNodes([partNode]).sort()).toEqual([
      "nested-custom",
      "nested-emotion",
      "part-delete-me",
    ]);
  });

  it("sends canvas node removals through journal cleanup", () => {
    const source = readFileSync(
      path.resolve(__dirname, "../useFlowNodes.ts"),
      "utf8"
    );
    expect(source).toContain("journalIdsForDeletedNodes");
    expect(source).toMatch(/change\.type === ["']remove["']/);
  });
});
