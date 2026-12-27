import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Edge } from "@xyflow/react";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";
import {
  cleanupCanvasAfterNodeRemoval,
  isEditableKeyboardTarget,
} from "./cleanupDeletedCanvasNodes";

const critic = {
  id: "part-critic",
  type: "part",
  position: { x: 0, y: 0 },
  data: { type: "partData", label: "Inner Critic", name: "Inner Critic" },
} as unknown as WorkshopNode;

const protector = {
  id: "part-protector",
  type: "part",
  position: { x: 200, y: 0 },
  data: { type: "partData", label: "Busy Protector", name: "Busy Protector" },
} as unknown as WorkshopNode;

const tension = {
  id: "tension-1",
  type: "tension",
  position: { x: 80, y: 160 },
  data: {
    type: "tensionData",
    label: "Tension",
    relationshipType: "tension",
    connectedNodes: [
      { part: critic, tensionDescription: "pushes" },
      { part: protector, tensionDescription: "numbs" },
    ],
  },
} as unknown as WorkshopNode;

const edges: Edge[] = [
  { id: "e-critic", source: "part-critic", target: "tension-1" },
  { id: "e-protector", source: "part-protector", target: "tension-1" },
];

describe("keyboard delete canvas cleanup", () => {
  it("removes a deleted part from remaining tensions and drops its edges", () => {
    const result = cleanupCanvasAfterNodeRemoval(
      [critic, protector, tension],
      edges,
      [critic]
    );

    expect(result.nodes.map((node) => node.id).sort()).toEqual([
      "part-protector",
      "tension-1",
    ]);
    expect(result.edges).toEqual([
      { id: "e-protector", source: "part-protector", target: "tension-1" },
    ]);

    const remainingTension = result.nodes.find((node) => node.id === "tension-1");
    expect(remainingTension?.type).toBe("tension");
    if (remainingTension?.type === "tension") {
      expect(
        remainingTension.data.connectedNodes.map((entry) => entry.part.id)
      ).toEqual(["part-protector"]);
    }
  });

  it("removes a deleted tension and every edge attached to it", () => {
    const result = cleanupCanvasAfterNodeRemoval(
      [critic, protector, tension],
      edges,
      [tension]
    );

    expect(result.nodes.map((node) => node.id).sort()).toEqual([
      "part-critic",
      "part-protector",
    ]);
    expect(result.edges).toEqual([]);
  });

  it("treats inputs, textareas, and contenteditable as typing targets", () => {
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    const textarea = { tagName: "TEXTAREA" } as unknown as EventTarget;
    const editable = {
      tagName: "DIV",
      isContentEditable: true,
    } as unknown as EventTarget;
    const nested = {
      tagName: "SPAN",
      closest: (selector: string) =>
        selector.includes("contenteditable") ? editable : null,
    } as unknown as EventTarget;
    const canvas = {
      tagName: "DIV",
      closest: () => null,
    } as unknown as EventTarget;

    expect(isEditableKeyboardTarget(input)).toBe(true);
    expect(isEditableKeyboardTarget(textarea)).toBe(true);
    expect(isEditableKeyboardTarget(editable)).toBe(true);
    expect(isEditableKeyboardTarget(nested)).toBe(true);
    expect(isEditableKeyboardTarget(canvas)).toBe(false);
  });

  it("wires keyboard removals through the shared cleanup helper", () => {
    const flow = readFileSync(
      path.resolve(__dirname, "../useFlowNodes.ts"),
      "utf8"
    );
    const canvas = readFileSync(
      path.resolve(__dirname, "../../components/Canvas.tsx"),
      "utf8"
    );
    expect(flow).toContain("cleanupCanvasAfterNodeRemoval");
    expect(canvas).toContain('["Backspace", "Delete"]');
    expect(canvas).toContain("isEditableKeyboardTarget");
    expect(canvas).toContain("canvasDeleteEnabled");
  });
});
