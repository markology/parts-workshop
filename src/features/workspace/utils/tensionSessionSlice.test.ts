import { describe, expect, it } from "vitest";
import type { TensionNode } from "@/features/workspace/types/Nodes";
import { tensionSessionSliceFromNode } from "./tensionSessionSlice";

describe("tensionSessionSliceFromNode", () => {
  it("includes part names, roles, notes, and tension descriptions", () => {
    const node = {
      id: "tension-1",
      type: "tension",
      position: { x: 0, y: 0 },
      data: {
        type: "tensionData",
        label: "Push / Pull",
        relationshipType: "tension",
        connectedNodes: [
          {
            tensionDescription: "Critic pushes for more productivity",
            part: {
              id: "part-1",
              type: "part",
              position: { x: 0, y: 0 },
              data: {
                type: "partData",
                label: "Inner Critic",
                name: "Inner Critic",
                partType: "manager",
                scratchpad: "Keeps standards high so nothing falls apart.",
                needs: [],
                fears: [],
                insights: [],
                Emotions: [],
                Thoughts: [],
                Sensations: [],
                Behaviors: [],
                Others: [],
                customImpressionBuckets: {},
              },
            },
          },
        ],
      },
    } as unknown as TensionNode;

    expect(tensionSessionSliceFromNode(node)).toEqual({
      tensionTitle: "Push / Pull",
      parts: [
        {
          label: "Inner Critic",
          role: "manager",
          notes: "Keeps standards high so nothing falls apart.",
          tensionDescription: "Critic pushes for more productivity",
        },
      ],
    });
  });
});
