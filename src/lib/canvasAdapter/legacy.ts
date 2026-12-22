import type { CanvasEdgeLike, CanvasNodeLike, CanvasSnapshot } from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseJsonIfNeeded(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

/** Coerce Prisma JSON nodes/edges into an array, including stringified or id-keyed objects. */
export function asCanvasArray(value: unknown): unknown[] {
  const parsed = parseJsonIfNeeded(value);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") {
    return Object.entries(parsed as Record<string, unknown>).map(
      ([key, entry]) => {
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          const record = entry as Record<string, unknown>;
          return typeof record.id === "string" && record.id
            ? record
            : { ...record, id: key };
        }
        return { id: key, value: entry };
      }
    );
  }
  return [];
}

function coerceAge(value: unknown): unknown {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return value;
}

function normalizeNodeData(data: unknown): Record<string, unknown> {
  const record = { ...asRecord(data) };
  if ("age" in record) {
    record.age = coerceAge(record.age);
  }
  if (Array.isArray(record.connectedNodes)) {
    record.connectedNodes = record.connectedNodes.map((connected) => {
      const item = asRecord(connected);
      if (item.part && typeof item.part === "object") {
        return { ...item, part: normalizeNodeLike(item.part, "connected-part") };
      }
      return connected;
    });
  }
  return record;
}

function normalizeNodeLike(value: unknown, fallbackId: string): CanvasNodeLike {
  const record = asRecord(value);
  const id =
    typeof record.id === "string" && record.id.trim()
      ? record.id
      : fallbackId;
  return {
    ...record,
    id,
    data: normalizeNodeData(record.data),
  };
}

function edgeFallbackId(
  source: string,
  target: string,
  index: number
): string {
  return `e-${source}-${target}-${index}`;
}

/**
 * Make a pre-PR-7 plaintext map safe to encrypt and persist:
 * arrays instead of objects/strings, stable ids, string ages, null-safe sidebar.
 */
export function normalizeCanvasSnapshot(
  snapshot:
    | (Partial<CanvasSnapshot> & {
        nodes?: unknown;
        edges?: unknown;
        sidebarImpressions?: unknown;
      })
    | null
    | undefined
): CanvasSnapshot {
  const rawNodes = asCanvasArray(snapshot?.nodes);
  const nodes = rawNodes.map((node, index) =>
    normalizeNodeLike(node, `legacy-node-${index}`)
  );
  const nodeIds = new Set(nodes.map((node) => node.id));

  const edges: CanvasEdgeLike[] = [];
  asCanvasArray(snapshot?.edges).forEach((edge, index) => {
    const record = asRecord(edge);
    const source = typeof record.source === "string" ? record.source : "";
    const target = typeof record.target === "string" ? record.target : "";
    if (!source || !target || !nodeIds.has(source) || !nodeIds.has(target)) {
      return;
    }
    const id =
      typeof record.id === "string" && record.id.trim()
        ? record.id
        : edgeFallbackId(source, target, index);
    edges.push({
      ...record,
      id,
      source,
      target,
      sourceHandle:
        typeof record.sourceHandle === "string" ? record.sourceHandle : null,
      targetHandle:
        typeof record.targetHandle === "string" ? record.targetHandle : null,
    });
  });

  const sidebar = parseJsonIfNeeded(snapshot?.sidebarImpressions);
  return {
    title: typeof snapshot?.title === "string" ? snapshot.title : "",
    notes: typeof snapshot?.notes === "string" ? snapshot.notes : undefined,
    nodes,
    edges,
    sidebarImpressions:
      sidebar && typeof sidebar === "object" ? sidebar : {},
    workspaceBgColor:
      typeof snapshot?.workspaceBgColor === "string"
        ? snapshot.workspaceBgColor
        : undefined,
    activeTheme:
      typeof snapshot?.activeTheme === "string"
        ? snapshot.activeTheme
        : undefined,
  };
}
