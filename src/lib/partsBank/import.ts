import { emptyLivingProfile } from "./payload";
import type { PartsBankImportMode, PartsBankPayload } from "./types";

export type ImportedPartNodeData = {
  type: "partData";
  partId: string;
  label: string;
  name: string;
  image?: string;
  partType: string;
  customPartType?: string;
  age?: number;
  gender?: string;
  scratchpad: string;
  needs: string[];
  fears: string[];
  insights: string[];
  Emotions: unknown[];
  Thoughts: unknown[];
  Sensations: unknown[];
  Behaviors: unknown[];
  Others: unknown[];
  customImpressionBuckets: Record<string, unknown>;
};

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asBucketMap(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function coreIdentity(
  payload: PartsBankPayload,
  partId: string
): Omit<
  ImportedPartNodeData,
  | "scratchpad"
  | "needs"
  | "fears"
  | "insights"
  | "Emotions"
  | "Thoughts"
  | "Sensations"
  | "Behaviors"
  | "Others"
  | "customImpressionBuckets"
> {
  const name = payload.name || payload.label || "Imported part";
  return {
    type: "partData",
    partId,
    label: payload.label || name,
    name,
    image: payload.image,
    partType: payload.partType || "custom",
    customPartType: payload.customPartType,
    age: payload.age,
    gender: payload.gender,
  };
}

/** Light import: core identity only. Living profile starts fresh on this map. */
export function lightImportPart(
  payload: PartsBankPayload,
  partId: string
): ImportedPartNodeData {
  const empty = emptyLivingProfile();
  return {
    ...coreIdentity(payload, partId),
    scratchpad: empty.scratchpad ?? "",
    needs: empty.needs ?? [],
    fears: empty.fears ?? [],
    insights: empty.insights ?? [],
    Emotions: [],
    Thoughts: [],
    Sensations: [],
    Behaviors: [],
    Others: [],
    customImpressionBuckets: {},
  };
}

/** Full import: core identity plus impressions, needs, fears, insights, scratchpad. */
export function fullImportPart(
  payload: PartsBankPayload,
  partId: string
): ImportedPartNodeData {
  return {
    ...coreIdentity(payload, partId),
    scratchpad: payload.scratchpad ?? "",
    needs: payload.needs ?? [],
    fears: payload.fears ?? [],
    insights: payload.insights ?? [],
    Emotions: asArray(payload.Emotions),
    Thoughts: asArray(payload.Thoughts),
    Sensations: asArray(payload.Sensations),
    Behaviors: asArray(payload.Behaviors),
    Others: asArray(payload.Others),
    customImpressionBuckets: asBucketMap(payload.customImpressionBuckets),
  };
}

export function importPartFromBank(
  payload: PartsBankPayload,
  partId: string,
  mode: PartsBankImportMode
): ImportedPartNodeData {
  return mode === "full"
    ? fullImportPart(payload, partId)
    : lightImportPart(payload, partId);
}

/**
 * Map a decrypted Parts Bank entry onto the workspace PartNode data shape.
 * Uses the full living profile so /parts shows the same saved node content
 * as a Full import, without inventing missing image, description, or impressions.
 */
export function bankEntryToPartNodeData(
  payload: PartsBankPayload,
  partId: string
): ImportedPartNodeData {
  const imported = fullImportPart(payload, partId);
  return {
    ...imported,
    image: imported.image || payload.imageUrl,
  };
}

export function importModeSummary(mode: PartsBankImportMode): string {
  return mode === "full"
    ? "Full import: identity, impressions, needs, fears, insights, and scratchpad carried in."
    : "Light import: name, type, and image carried in. Impressions and notes start fresh on this map.";
}

/** User-facing history choice for creating a workspace from saved parts. */
export function workspaceHistoryChoice(mode: PartsBankImportMode): {
  label: string;
  helper: string;
} {
  return mode === "full"
    ? {
        label: "Bring their history",
        helper:
          "Copies impressions, needs, fears, insights, and the scratchpad into the new workspace.",
      }
    : {
        label: "Start fresh",
        helper:
          "Copies name, type, image, and similar identity fields. Impressions and notes start empty on this map.",
      };
}
