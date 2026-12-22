import type { CanvasNodeLike } from "@/lib/canvasAdapter/types";
import type { PartsBankPayload } from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function asStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) ? (value as string[]) : undefined;
}

export function bankPartIdFromNode(node: CanvasNodeLike): string | null {
  if (typeof node.partId === "string" && node.partId.trim()) {
    return node.partId;
  }
  const data = asRecord(node.data);
  if (typeof data.partId === "string" && data.partId.trim()) {
    return data.partId;
  }
  return null;
}

export function partDisplayName(node: CanvasNodeLike): string {
  const data = asRecord(node.data);
  const name = asString(data.name)?.trim() ?? "";
  const label = asString(data.label)?.trim() ?? "";
  return name || label;
}

/** Skip unnamed / seed-empty parts so the bank does not fill with clutter. */
export function isSavableBankPart(node: CanvasNodeLike): boolean {
  if (node.type !== "part" && asRecord(node.data).type !== "partData") {
    return false;
  }
  return partDisplayName(node).length > 0;
}

export function extractPartsBankPayload(node: CanvasNodeLike): PartsBankPayload {
  const data = asRecord(node.data);
  const name = partDisplayName(node);
  return {
    v: 1,
    name,
    label: asString(data.label) ?? name,
    image: asString(data.image),
    partType: asString(data.partType),
    customPartType: asString(data.customPartType),
    age: asNumber(data.age),
    gender: asString(data.gender),
    scratchpad: asString(data.scratchpad),
    needs: asStringArray(data.needs),
    fears: asStringArray(data.fears),
    insights: asStringArray(data.insights),
    Emotions: data.Emotions,
    Thoughts: data.Thoughts,
    Sensations: data.Sensations,
    Behaviors: data.Behaviors,
    Others: data.Others,
    customImpressionBuckets: data.customImpressionBuckets,
  };
}

export function emptyLivingProfile(): Pick<
  PartsBankPayload,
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
  return {
    scratchpad: "",
    needs: [],
    fears: [],
    insights: [],
    Emotions: [],
    Thoughts: [],
    Sensations: [],
    Behaviors: [],
    Others: [],
    customImpressionBuckets: {},
  };
}
