import { toast } from "react-hot-toast";
import type { Edge } from "@xyflow/react";
import { saveCanvasMap } from "@/lib/canvasAdapter/client";
import { holdVaultKeys, releaseVaultKeys } from "@/lib/crypto/keyHolder";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";
import { stampBankPartIdOnNode } from "@/lib/partsBank/canonical";
import { bankPartIdFromNode } from "@/lib/partsBank/payload";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";
import { useWorkingStore } from "../stores/useWorkingStore";
import { readLiveCanvas } from "./liveCanvas";

export type WorkingMapSnapshot = {
  mapId: string;
  hydrated: boolean;
  title: string;
  nodes: WorkshopNode[];
  edges: Edge[];
  sidebarImpressions: unknown;
  workspaceBgColor?: string;
  activeTheme?: string;
};

type SaveImpl = (
  mapId: string,
  snapshot: CanvasSnapshot
) => Promise<CanvasSnapshot & { id: string }>;

const lastSavedFingerprint = new Map<string, string>();
const lastWorkingSnapshot = new Map<string, WorkingMapSnapshot>();
const saveChains = new Map<string, Promise<unknown>>();

let saveImpl: SaveImpl = (mapId, snapshot) => saveCanvasMap(mapId, snapshot);

export function setMapSaveImplForTests(impl: SaveImpl): void {
  saveImpl = impl;
}

export function resetMapSaveCoordinatorForTests(): void {
  lastSavedFingerprint.clear();
  lastWorkingSnapshot.clear();
  saveChains.clear();
  saveImpl = (mapId, snapshot) => saveCanvasMap(mapId, snapshot);
}

function stableNode(node: WorkshopNode): Record<string, unknown> {
  return {
    id: node.id,
    type: node.type,
    position: node.position,
    data: node.data,
    parentId: (node as { parentId?: string }).parentId,
    hidden: node.hidden,
    style: node.style,
    partId: (node as { partId?: string }).partId,
  };
}

function stableEdge(edge: Edge): Record<string, unknown> {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    data: edge.data,
    label: edge.label,
  };
}

export function fingerprintMapSnapshot(
  snapshot: Pick<
    WorkingMapSnapshot,
    "nodes" | "edges" | "sidebarImpressions" | "workspaceBgColor"
  >
): string {
  return JSON.stringify({
    nodes: snapshot.nodes.map(stableNode),
    edges: snapshot.edges.map(stableEdge),
    sidebarImpressions: snapshot.sidebarImpressions,
    workspaceBgColor: snapshot.workspaceBgColor ?? null,
  });
}

export function captureWorkingSnapshot(
  mapId: string,
  activeTheme?: string
): WorkingMapSnapshot {
  const store = useWorkingStore.getState();
  const live = readLiveCanvas(mapId);
  const sameMap = store.mapId === mapId;
  return {
    mapId,
    hydrated: sameMap && store.hydrated,
    title: "",
    nodes: (live?.nodes ?? (sameMap ? store.nodes : [])) as WorkshopNode[],
    edges: (live?.edges ?? (sameMap ? store.edges : [])) as Edge[],
    sidebarImpressions: sameMap
      ? store.sidebarImpressions
      : {},
    workspaceBgColor: sameMap ? store.workspaceBgColor : undefined,
    activeTheme,
  };
}

export function canSaveWorkingSnapshot(snapshot: WorkingMapSnapshot): boolean {
  return Boolean(snapshot.mapId) && snapshot.hydrated;
}

export function noteWorkingMapState(
  mapId: string,
  activeTheme?: string
): void {
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot)) return;
  lastWorkingSnapshot.set(mapId, snapshot);
}

export function rememberLoadedMap(mapId: string, activeTheme?: string): void {
  if (!mapId) return;
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!snapshot.hydrated) return;
  lastWorkingSnapshot.set(mapId, snapshot);
  lastSavedFingerprint.set(mapId, fingerprintMapSnapshot(snapshot));
}

function snapshotForLeave(
  mapId: string,
  activeTheme?: string
): WorkingMapSnapshot | null {
  const current = captureWorkingSnapshot(mapId, activeTheme);
  if (canSaveWorkingSnapshot(current)) {
    lastWorkingSnapshot.set(mapId, current);
    return current;
  }
  return lastWorkingSnapshot.get(mapId) ?? null;
}

export function isWorkingMapDirty(
  mapId: string,
  activeTheme?: string
): boolean {
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot)) return false;
  const previous = lastSavedFingerprint.get(mapId);
  if (previous === undefined) return true;
  return fingerprintMapSnapshot(snapshot) !== previous;
}

function nodesMatchSavedSnapshot(
  current: WorkshopNode[],
  savedFrom: WorkshopNode[]
): boolean {
  return (
    fingerprintMapSnapshot({
      nodes: current,
      edges: [],
      sidebarImpressions: {},
    }) ===
    fingerprintMapSnapshot({
      nodes: savedFrom,
      edges: [],
      sidebarImpressions: {},
    })
  );
}

function mergeBankLinks(
  current: WorkshopNode[],
  savedNodes: WorkshopNode[]
): WorkshopNode[] {
  const savedById = new Map(savedNodes.map((node) => [node.id, node]));
  return current.map((node) => {
    const saved = savedById.get(node.id);
    const bankPartId = saved ? bankPartIdFromNode(saved) : null;
    if (!bankPartId) return node;
    return stampBankPartIdOnNode(node, bankPartId) as WorkshopNode;
  });
}

export function applySavedMapToStore(
  mapId: string,
  saved: CanvasSnapshot & { id?: string },
  savedFromNodes?: WorkshopNode[]
): void {
  const store = useWorkingStore.getState();
  if (!mapId || store.mapId !== mapId) return;
  if (!Array.isArray(saved.nodes)) return;

  const live = readLiveCanvas(mapId);
  const currentNodes = (live?.nodes ?? store.nodes) as WorkshopNode[];
  const baseline = (savedFromNodes ?? saved.nodes) as WorkshopNode[];
  const savedNodes = saved.nodes as WorkshopNode[];

  const nextNodes = nodesMatchSavedSnapshot(currentNodes, baseline)
    ? savedNodes
    : mergeBankLinks(currentNodes, savedNodes);

  store.setState({ nodes: nextNodes });
  if (live) {
    live.nodes = nextNodes;
  }
}

export function waitForMapSave(mapId: string): Promise<void> {
  const pending = saveChains.get(mapId);
  if (!pending) return Promise.resolve();
  return pending.then(
    () => undefined,
    () => undefined
  );
}

function chainMapSave<T>(mapId: string, task: () => Promise<T>): Promise<T> {
  const previous = saveChains.get(mapId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(async () => {
    holdVaultKeys();
    try {
      return await task();
    } finally {
      releaseVaultKeys();
    }
  });
  saveChains.set(mapId, run);
  return run.finally(() => {
    if (saveChains.get(mapId) === run) {
      saveChains.delete(mapId);
    }
  });
}

export function queueCanvasSave(
  mapId: string,
  snapshot: CanvasSnapshot
): Promise<CanvasSnapshot & { id: string }> {
  if (!mapId) {
    return Promise.reject(new Error("Cannot save this map"));
  }

  return chainMapSave(mapId, () => saveImpl(mapId, snapshot));
}

export function enqueueMapSave(
  snapshot: WorkingMapSnapshot
): Promise<CanvasSnapshot & { id: string }> {
  if (!canSaveWorkingSnapshot(snapshot)) {
    return Promise.reject(new Error("Cannot save this map"));
  }

  const mapId = snapshot.mapId;
  return chainMapSave(mapId, async () => {
    const saved = await saveImpl(mapId, {
      title: snapshot.title,
      nodes: snapshot.nodes,
      edges: snapshot.edges,
      sidebarImpressions: snapshot.sidebarImpressions,
      workspaceBgColor: snapshot.workspaceBgColor,
      activeTheme: snapshot.activeTheme,
    });
    applySavedMapToStore(mapId, saved, snapshot.nodes);
    lastSavedFingerprint.set(
      mapId,
      fingerprintMapSnapshot({
        nodes: saved.nodes as WorkshopNode[],
        edges: (saved.edges ?? snapshot.edges) as Edge[],
        sidebarImpressions:
          saved.sidebarImpressions ?? snapshot.sidebarImpressions,
        workspaceBgColor: saved.workspaceBgColor ?? snapshot.workspaceBgColor,
      })
    );
    return saved;
  });
}

export async function saveWorkingMap(
  mapId: string,
  activeTheme?: string
): Promise<(CanvasSnapshot & { id: string }) | null> {
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot)) return null;
  return enqueueMapSave(snapshot);
}

export async function saveLeavingMap(
  mapId: string,
  activeTheme?: string
): Promise<void> {
  if (!mapId) return;
  const snapshot = snapshotForLeave(mapId, activeTheme);
  if (!snapshot || !canSaveWorkingSnapshot(snapshot)) return;
  const previous = lastSavedFingerprint.get(mapId);
  if (
    previous !== undefined &&
    fingerprintMapSnapshot(snapshot) === previous
  ) {
    return;
  }

  holdVaultKeys();
  try {
    await enqueueMapSave(snapshot);
  } catch {
    toast.error("Failed to save map");
  } finally {
    releaseVaultKeys();
  }
}

