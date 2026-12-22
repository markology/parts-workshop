import { IMPRESSION_BUCKETS } from "./types";
import type {
  PartsBankHistoryEntry,
  PartsBankHistoryKind,
  PartsBankPayload,
} from "./types";

export type ShiftPartInput = {
  name: string;
  partType?: string;
  customPartType?: string;
  scratchpad?: string;
  note?: string;
};

export type MergePartsInput = {
  name: string;
  partType?: string;
  customPartType?: string;
  note?: string;
};

export type SplitPartResultInput = {
  name: string;
  partType?: string;
  customPartType?: string;
};

function roleLabel(payload: {
  partType?: string;
  customPartType?: string;
}): string {
  if (payload.partType === "custom" && payload.customPartType) {
    return payload.customPartType;
  }
  return payload.customPartType || payload.partType || "custom";
}

function identityLabel(payload: {
  name?: string;
  label?: string;
  partType?: string;
  customPartType?: string;
}): string {
  const name = (payload.name || payload.label || "Untitled part").trim();
  return `${name} (${roleLabel(payload)})`;
}

export function appendHistory(
  payload: PartsBankPayload,
  kind: PartsBankHistoryKind,
  summary: string,
  note?: string
): PartsBankPayload {
  const entry: PartsBankHistoryEntry = {
    at: new Date().toISOString(),
    kind,
    summary,
    ...(note?.trim() ? { note: note.trim() } : {}),
  };
  return {
    ...payload,
    history: [...(payload.history ?? []), entry],
  };
}

export function shiftPartPayload(
  payload: PartsBankPayload,
  input: ShiftPartInput
): PartsBankPayload {
  const nextName = input.name.trim() || payload.name;
  const nextType = input.partType?.trim() || payload.partType || "custom";
  const nextCustom =
    nextType === "custom"
      ? input.customPartType?.trim() || payload.customPartType
      : undefined;
  const next: PartsBankPayload = {
    ...payload,
    name: nextName,
    label: nextName,
    partType: nextType,
    customPartType: nextCustom,
    scratchpad:
      input.scratchpad !== undefined ? input.scratchpad : payload.scratchpad,
  };
  return appendHistory(
    next,
    "shift",
    `Shifted role from ${identityLabel(payload)} -> ${identityLabel(next)}`,
    input.note
  );
}

function uniqueStrings(values: Array<string[] | undefined>): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const list of values) {
    for (const item of list ?? []) {
      const key = item.trim();
      if (!key || seen.has(key.toLowerCase())) continue;
      seen.add(key.toLowerCase());
      next.push(item);
    }
  }
  return next;
}

function impressionKey(value: unknown): string {
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && id) return `id:${id}`;
  }
  return `json:${JSON.stringify(value)}`;
}

function mergeImpressions(values: unknown[]): unknown[] {
  const seen = new Set<string>();
  const next: unknown[] = [];
  for (const bucket of values) {
    if (!Array.isArray(bucket)) continue;
    for (const item of bucket) {
      const key = impressionKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(item);
    }
  }
  return next;
}

function mergeScratchpads(values: Array<string | undefined>): string {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const value of values) {
    const text = value?.trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    next.push(text);
  }
  return next.join("\n\n");
}

export function defaultMergedName(sources: PartsBankPayload[]): string {
  const names = sources
    .map((source) => source.name || source.label || "")
    .filter(Boolean);
  if (names.length === 0) return "Unified part";
  if (names.length === 1) return names[0]!;
  return names.join(" + ");
}

export function mergePartPayloads(
  sources: PartsBankPayload[],
  input: MergePartsInput
): PartsBankPayload {
  if (sources.length < 2) {
    throw new Error("Merge needs at least two parts");
  }
  const name = input.name.trim() || defaultMergedName(sources);
  const partType = input.partType?.trim() || sources[0]?.partType || "custom";
  const customPartType =
    partType === "custom"
      ? input.customPartType?.trim() || sources[0]?.customPartType
      : undefined;
  const buckets = Object.fromEntries(
    IMPRESSION_BUCKETS.map((bucket) => [
      bucket,
      mergeImpressions(sources.map((source) => source[bucket])),
    ])
  );
  const customImpressionBuckets: Record<string, unknown> = {};
  for (const source of sources) {
    const custom = source.customImpressionBuckets;
    if (!custom || typeof custom !== "object" || Array.isArray(custom)) continue;
    for (const [key, bucket] of Object.entries(
      custom as Record<string, unknown>
    )) {
      customImpressionBuckets[key] = mergeImpressions([
        customImpressionBuckets[key],
        bucket,
      ]);
    }
  }

  const merged: PartsBankPayload = {
    v: 1,
    name,
    label: name,
    image: sources.find((source) => source.image)?.image,
    partType,
    customPartType,
    scratchpad: mergeScratchpads(sources.map((source) => source.scratchpad)),
    needs: uniqueStrings(sources.map((source) => source.needs)),
    fears: uniqueStrings(sources.map((source) => source.fears)),
    insights: uniqueStrings(sources.map((source) => source.insights)),
    ...buckets,
    customImpressionBuckets,
  };

  return appendHistory(
    merged,
    "merge",
    `Merged from ${sources.map((source) => identityLabel(source)).join(" + ")}`,
    input.note
  );
}

export function markMergedSource(
  source: PartsBankPayload,
  unifiedName: string,
  note?: string
): PartsBankPayload {
  return appendHistory(
    source,
    "merge",
    `Merged into ${unifiedName}`,
    note
  );
}

export function splitPartPayloads(
  source: PartsBankPayload,
  results: SplitPartResultInput[],
  note?: string
): { source: PartsBankPayload; created: PartsBankPayload[] } {
  const cleaned = results
    .map((result) => ({
      name: result.name.trim(),
      partType: result.partType?.trim() || "custom",
      customPartType:
        (result.partType?.trim() || "custom") === "custom"
          ? result.customPartType?.trim()
          : undefined,
    }))
    .filter((result) => result.name);
  if (cleaned.length < 2) {
    throw new Error("Split needs at least two resulting parts");
  }

  const created = cleaned.map((result) =>
    appendHistory(
      {
        v: 1,
        name: result.name,
        label: result.name,
        partType: result.partType,
        customPartType: result.customPartType,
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
      },
      "split",
      `Split from ${identityLabel(source)}`,
      note
    )
  );

  return {
    source: appendHistory(
      source,
      "split",
      `Split into ${cleaned.map((result) => identityLabel(result)).join(" + ")}`,
      note
    ),
    created,
  };
}

export function fadePartPayload(
  payload: PartsBankPayload,
  note?: string
): PartsBankPayload {
  return appendHistory(payload, "fade", "Faded away", note);
}

export function restorePartPayload(
  payload: PartsBankPayload,
  note?: string
): PartsBankPayload {
  return appendHistory(payload, "restore", "Restored", note);
}

export function isActiveBankStatus(status: string | null | undefined): boolean {
  return !status || status === "ACTIVE";
}
