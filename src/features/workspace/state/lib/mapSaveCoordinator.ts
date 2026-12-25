import { toast } from "react-hot-toast";
import type { Edge } from "@xyflow/react";
import {
  claimSaveSeq,
  encryptMapForExit,
  isMapSaveConflicted,
  markMapSaveConflict,
  keepaliveFits,
  saveCanvasMap,
  sendEncryptedMapBody,
  StaleMapSaveError,
} from "@/lib/canvasAdapter/client";
import { holdVaultKeys, releaseVaultKeys } from "@/lib/crypto/keyHolder";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";
import { stampBankPartIdOnNode } from "@/lib/partsBank/canonical";
import { bankPartIdFromNode } from "@/lib/partsBank/payload";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";
import { useWorkingStore } from "../stores/useWorkingStore";
import { clearLiveCanvas, readLiveCanvas } from "./liveCanvas";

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
  snapshot: CanvasSnapshot,
  saveSeq: number
) => Promise<CanvasSnapshot & { id: string }>;

const lastSavedFingerprint = new Map<string, string>();
const saveChains = new Map<string, Promise<unknown>>();

type PendingExitSave = {
  mapId: string;
  fingerprint: string;
  body: string;
  bytes: number;
  keepalive: boolean;
  saveSeq: number;
};

type ExitEncrypt = (
  mapId: string,
  snapshot: CanvasSnapshot
) => Promise<{ body: string; bytes: number; keepalive: boolean }>;
type ExitSend = (
  mapId: string,
  body: string,
  keepalive: boolean
) => Promise<void>;

let saveImpl: SaveImpl = (mapId, snapshot, saveSeq) =>
  saveCanvasMap(mapId, snapshot, undefined, saveSeq);
let exitEncrypt: ExitEncrypt = (mapId, snapshot) =>
  encryptMapForExit(mapId, snapshot);
let exitSend: ExitSend = (mapId, body, keepalive) =>
  sendEncryptedMapBody(mapId, body, keepalive);
let pendingExit: PendingExitSave | null = null;
let exitPrepare: Promise<void> | null = null;
let exitFlush: Promise<void> | null = null;
let lastExitNote: string | null = null;
const conflictToastShown = new Set<string>();

export const MAP_CHANGED_ELSEWHERE =
  "This map was changed in another tab or device. Refresh to get the latest. Your latest changes here were not saved.";

function noteForeignMapConflict(mapId: string, error: unknown): boolean {
  if (!(error instanceof StaleMapSaveError) || error.reason !== "elsewhere") {
    return false;
  }
  markMapSaveConflict(mapId);
  if (!conflictToastShown.has(mapId)) {
    conflictToastShown.add(mapId);
    toast.error(MAP_CHANGED_ELSEWHERE);
  }
  return true;
}

export function setMapSaveImplForTests(impl: SaveImpl): void {
  saveImpl = impl;
}

export function setExitSaveImplForTests(
  encrypt: ExitEncrypt,
  send: ExitSend
): void {
  exitEncrypt = encrypt;
  exitSend = send;
}

export function resetMapSaveCoordinatorForTests(): void {
  lastSavedFingerprint.clear();
  saveChains.clear();
  pendingExit = null;
  exitPrepare = null;
  exitFlush = null;
  lastExitNote = null;
  conflictToastShown.clear();
  saveImpl = (mapId, snapshot, saveSeq) =>
    saveCanvasMap(mapId, snapshot, undefined, saveSeq);
  exitEncrypt = (mapId, snapshot) => encryptMapForExit(mapId, snapshot);
  exitSend = (mapId, body, keepalive) =>
    sendEncryptedMapBody(mapId, body, keepalive);
}

export function lastExitSaveNote(): string | null {
  return lastExitNote;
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

export function rememberLoadedMap(mapId: string, activeTheme?: string): void {
  if (!mapId) return;
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!snapshot.hydrated) return;
  lastSavedFingerprint.set(mapId, fingerprintMapSnapshot(snapshot));
}

export function isWorkingMapDirty(
  mapId: string,
  activeTheme?: string
): boolean {
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot)) return false;
  if (isMapSaveConflicted(mapId)) return false;
  const previous = lastSavedFingerprint.get(mapId);
  if (previous === undefined) return false;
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
  if (isMapSaveConflicted(mapId)) {
    noteForeignMapConflict(mapId, new StaleMapSaveError("elsewhere"));
    return Promise.reject(new StaleMapSaveError("elsewhere"));
  }

  const saveSeq = claimSaveSeq(mapId);
  return chainMapSave(mapId, async () => {
    try {
      return await saveImpl(mapId, snapshot, saveSeq);
    } catch (error) {
      noteForeignMapConflict(mapId, error);
      throw error;
    }
  });
}

export function enqueueMapSave(
  snapshot: WorkingMapSnapshot
): Promise<CanvasSnapshot & { id: string }> {
  if (!canSaveWorkingSnapshot(snapshot)) {
    return Promise.reject(new Error("Cannot save this map"));
  }

  const mapId = snapshot.mapId;
  if (isMapSaveConflicted(mapId)) {
    noteForeignMapConflict(mapId, new StaleMapSaveError("elsewhere"));
    return Promise.reject(new StaleMapSaveError("elsewhere"));
  }
  const saveSeq = claimSaveSeq(mapId);
  return chainMapSave(mapId, async () => {
    try {
      const saved = await saveImpl(
        mapId,
        {
          title: snapshot.title,
          nodes: snapshot.nodes,
          edges: snapshot.edges,
          sidebarImpressions: snapshot.sidebarImpressions,
          workspaceBgColor: snapshot.workspaceBgColor,
          activeTheme: snapshot.activeTheme,
        },
        saveSeq
      );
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
    } catch (error) {
      noteForeignMapConflict(mapId, error);
      throw error;
    }
  });
}

export async function saveWorkingMap(
  mapId: string,
  activeTheme?: string
): Promise<(CanvasSnapshot & { id: string }) | null> {
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot)) return null;
  try {
    return await enqueueMapSave(snapshot);
  } catch (error) {
    if (noteForeignMapConflict(mapId, error)) return null;
    throw error;
  }
}

export async function saveLeavingMap(
  mapId: string,
  activeTheme?: string
): Promise<void> {
  if (!mapId) return;
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  clearLiveCanvas(mapId);
  if (!canSaveWorkingSnapshot(snapshot)) return;
  if (exitFlush) {
    await exitFlush.catch(() => undefined);
  }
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
  } catch (error) {
    if (!noteForeignMapConflict(mapId, error)) {
      if (!(error instanceof StaleMapSaveError)) {
        toast.error("Failed to save map");
      }
    }
  } finally {
    releaseVaultKeys();
  }
}

function stampExitBody(
  encrypted: { body: string; bytes: number; keepalive: boolean },
  saveSeq: number
): { body: string; bytes: number; keepalive: boolean } {
  try {
    const payload = JSON.parse(encrypted.body) as Record<string, unknown>;
    const stamped = JSON.stringify({ ...payload, saveSeq });
    const bytes = new TextEncoder().encode(stamped).length;
    return {
      body: stamped,
      bytes,
      keepalive: encrypted.keepalive && keepaliveFits(bytes),
    };
  } catch {
    return encrypted;
  }
}

function snapshotPayload(snapshot: WorkingMapSnapshot): CanvasSnapshot {
  return {
    title: snapshot.title,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    sidebarImpressions: snapshot.sidebarImpressions,
    workspaceBgColor: snapshot.workspaceBgColor,
    activeTheme: snapshot.activeTheme,
  };
}

export async function prepareExitSave(
  mapId: string,
  activeTheme?: string
): Promise<void> {
  const run = prepareExitSaveNow(mapId, activeTheme);
  exitPrepare = run;
  try {
    await run;
  } finally {
    if (exitPrepare === run) exitPrepare = null;
  }
}

async function prepareExitSaveNow(
  mapId: string,
  activeTheme?: string
): Promise<void> {
  if (!mapId || isMapSaveConflicted(mapId)) return;
  const snapshot = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(snapshot) || !isWorkingMapDirty(mapId, activeTheme)) {
    if (pendingExit?.mapId === mapId) pendingExit = null;
    return;
  }
  const fingerprint = fingerprintMapSnapshot(snapshot);
  if (
    pendingExit &&
    pendingExit.mapId === mapId &&
    pendingExit.fingerprint === fingerprint
  ) {
    return;
  }

  const saveSeq = claimSaveSeq(mapId);
  holdVaultKeys();
  try {
    const encrypted = await exitEncrypt(mapId, snapshotPayload(snapshot));
    const latest = captureWorkingSnapshot(mapId, activeTheme);
    if (
      !canSaveWorkingSnapshot(latest) ||
      fingerprintMapSnapshot(latest) !== fingerprint
    ) {
      return;
    }
    const stamped = stampExitBody(encrypted, saveSeq);
    pendingExit = {
      mapId,
      fingerprint,
      body: stamped.body,
      bytes: stamped.bytes,
      keepalive: stamped.keepalive,
      saveSeq,
    };
  } catch {
    // Keep any earlier encrypted copy. A failed refresh must not drop it.
  } finally {
    releaseVaultKeys();
  }
}

export async function flushExitSave(
  mapId: string,
  activeTheme?: string
): Promise<void> {
  if (!mapId) return;
  if (isMapSaveConflicted(mapId)) {
    noteForeignMapConflict(mapId, new StaleMapSaveError("elsewhere"));
    return;
  }
  if (exitFlush) return exitFlush;

  const first = captureWorkingSnapshot(mapId, activeTheme);
  if (!canSaveWorkingSnapshot(first)) return;
  if (!isWorkingMapDirty(mapId, activeTheme)) return;

  // A later number must not leave this tab until the earlier save has answered.
  // Otherwise a tab that is behind can pass the server while its first refusal
  // is still in flight, and its older map replaces the newer one.
  exitFlush = chainMapSave(mapId, async () => {
    holdVaultKeys();
    try {
      while (isWorkingMapDirty(mapId, activeTheme) && !isMapSaveConflicted(mapId)) {
        const snapshot = captureWorkingSnapshot(mapId, activeTheme);
        if (!canSaveWorkingSnapshot(snapshot)) break;
        const fingerprint = fingerprintMapSnapshot(snapshot);
        let body: string;
        let bytes: number;
        let keepalive: boolean;
        if (
          pendingExit &&
          pendingExit.mapId === mapId &&
          pendingExit.fingerprint === fingerprint
        ) {
          body = pendingExit.body;
          bytes = pendingExit.bytes;
          keepalive = pendingExit.keepalive;
        } else {
          const saveSeq = claimSaveSeq(mapId);
          const encrypted = await exitEncrypt(mapId, snapshotPayload(snapshot));
          const stamped = stampExitBody(encrypted, saveSeq);
          body = stamped.body;
          bytes = stamped.bytes;
          keepalive = stamped.keepalive;
        }

        lastExitNote = keepalive
          ? null
          : `Exit save body was ${bytes} bytes, over the 64 KiB keepalive limit, so it was sent without keepalive.`;

        await exitSend(mapId, body, keepalive);
        lastSavedFingerprint.set(mapId, fingerprint);
        if (pendingExit?.mapId === mapId) pendingExit = null;
      }
    } catch (error) {
      if (!noteForeignMapConflict(mapId, error)) {
        if (!(error instanceof StaleMapSaveError)) {
          toast.error("Failed to save map");
        }
      }
    } finally {
      releaseVaultKeys();
    }
  }).finally(() => {
    exitFlush = null;
  });

  return exitFlush;
}

