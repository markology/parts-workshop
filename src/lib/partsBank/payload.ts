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
    history: Array.isArray(data.history)
      ? (data.history as PartsBankPayload["history"])
      : undefined,
    imageUrl: asString(data.imageUrl) ?? asString(data.image),
  };
}

function bucketCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

export function livingProfileIsEmpty(payload: PartsBankPayload): boolean {
  const custom = payload.customImpressionBuckets;
  const customCount =
    custom && typeof custom === "object" && !Array.isArray(custom)
      ? Object.values(custom as Record<string, unknown>).reduce<number>(
          (sum, bucket) => sum + bucketCount(bucket),
          0
        )
      : 0;

  return (
    !(payload.scratchpad && payload.scratchpad.trim()) &&
    (payload.needs?.length ?? 0) === 0 &&
    (payload.fears?.length ?? 0) === 0 &&
    (payload.insights?.length ?? 0) === 0 &&
    bucketCount(payload.Emotions) === 0 &&
    bucketCount(payload.Thoughts) === 0 &&
    bucketCount(payload.Sensations) === 0 &&
    bucketCount(payload.Behaviors) === 0 &&
    bucketCount(payload.Others) === 0 &&
    customCount === 0
  );
}

/**
 * Light import leaves a map-local copy with an empty living profile.
 * Saving that copy must not wipe the richer Parts Bank profile.
 */
export function mergeBankPayload(
  incoming: PartsBankPayload,
  existing: PartsBankPayload | null | undefined
): PartsBankPayload {
  if (!existing) return incoming;
  const merged =
    !livingProfileIsEmpty(incoming) || livingProfileIsEmpty(existing)
      ? incoming
      : {
          ...incoming,
          scratchpad: existing.scratchpad,
          needs: existing.needs,
          fears: existing.fears,
          insights: existing.insights,
          Emotions: existing.Emotions,
          Thoughts: existing.Thoughts,
          Sensations: existing.Sensations,
          Behaviors: existing.Behaviors,
          Others: existing.Others,
          customImpressionBuckets: existing.customImpressionBuckets,
        };
  return {
    ...merged,
    history: incoming.history ?? existing.history,
    pinned: incoming.pinned ?? existing.pinned,
    moodTheme: incoming.moodTheme ?? existing.moodTheme,
    image: incoming.image ?? existing.image,
    imageUrl: incoming.imageUrl ?? existing.imageUrl ?? incoming.image ?? existing.image,
  };
}

export function bankIdentityKey(payload: {
  name?: string;
  label?: string;
  partType?: string;
  customPartType?: string;
}): string {
  const name = (payload.name || payload.label || "").trim().toLowerCase();
  const type = (payload.customPartType || payload.partType || "custom")
    .trim()
    .toLowerCase();
  return `${name}::${type}`;
}

/** Keep only the encrypted living-profile fields, dropping list metadata. */
export function toPartsBankPayload(entry: PartsBankPayload): PartsBankPayload {
  return {
    v: 1,
    name: entry.name,
    label: entry.label,
    image: entry.image,
    partType: entry.partType,
    customPartType: entry.customPartType,
    age: entry.age,
    gender: entry.gender,
    scratchpad: entry.scratchpad,
    needs: entry.needs,
    fears: entry.fears,
    insights: entry.insights,
    Emotions: entry.Emotions,
    Thoughts: entry.Thoughts,
    Sensations: entry.Sensations,
    Behaviors: entry.Behaviors,
    Others: entry.Others,
    customImpressionBuckets: entry.customImpressionBuckets,
    history: entry.history,
    pinned: entry.pinned,
    moodTheme: entry.moodTheme,
    imageUrl: entry.imageUrl ?? entry.image,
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
