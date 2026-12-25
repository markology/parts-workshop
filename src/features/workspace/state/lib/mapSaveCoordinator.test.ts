import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createEmptyImpressionGroups, useWorkingStore } from "../stores/useWorkingStore";
import {
  applySavedMapToStore,
  captureWorkingSnapshot,
  enqueueMapSave,
  rememberLoadedMap,
  resetMapSaveCoordinatorForTests,
  flushExitSave,
  lastExitSaveNote,
  prepareExitSave,
  saveLeavingMap,
  saveWorkingMap,
  setExitSaveImplForTests,
  setMapSaveImplForTests,
  waitForMapSave,
  MAP_CHANGED_ELSEWHERE,
} from "./mapSaveCoordinator";
import {
  keepaliveFits,
  KEEPALIVE_BODY_LIMIT,
  clearCanvasAdapterMemory,
  StaleMapSaveError,
} from "@/lib/canvasAdapter/client";
import { toast } from "react-hot-toast";

vi.mock("react-hot-toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));
import { clearLiveCanvas, publishLiveCanvas } from "./liveCanvas";
import type { WorkshopNode } from "@/features/workspace/types/Nodes";

const MAP_A = "map-a";
const MAP_B = "map-b";

function part(id: string, name: string, extra: Record<string, unknown> = {}): WorkshopNode {
  return {
    id,
    type: "part",
    position: { x: 0, y: 0 },
    data: { type: "partData", name, label: name, ...extra },
  } as WorkshopNode;
}

function hydrate(mapId: string, nodes: WorkshopNode[]) {
  useWorkingStore.getState().setState({
    mapId,
    nodes,
    edges: [],
    sidebarImpressions: createEmptyImpressionGroups(),
    journalEntries: [],
    hydrated: true,
  });
  publishLiveCanvas(mapId, nodes, []);
  rememberLoadedMap(mapId);
}

describe("saving a map when leaving it", () => {
  const saved: Array<{ mapId: string; nodeIds: string[]; names: string[] }> = [];

  beforeEach(() => {
    saved.length = 0;
    resetMapSaveCoordinatorForTests();
    clearCanvasAdapterMemory();
    clearLiveCanvas();
    vi.mocked(toast.error).mockClear();
    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [],
      edges: [],
      sidebarImpressions: createEmptyImpressionGroups(),
      journalEntries: [],
      hydrated: false,
    });
    setMapSaveImplForTests(async (mapId, snapshot) => {
      saved.push({
        mapId,
        nodeIds: snapshot.nodes.map((node) => node.id),
        names: snapshot.nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot };
    });
    setExitSaveImplForTests(
      async () => ({ body: "encrypted", bytes: 16, keepalive: true }),
      async () => undefined
    );
  });

  afterEach(() => {
    resetMapSaveCoordinatorForTests();
    clearLiveCanvas();
  });

  it("saves unsaved live canvas changes even if the store has not caught up", async () => {
    hydrate(MAP_A, [part("part-1", "Critic")]);
    const moved = [{ ...part("part-1", "Critic"), position: { x: 40, y: 80 } }];
    publishLiveCanvas(MAP_A, moved, []);

    const snapshot = captureWorkingSnapshot(MAP_A);
    expect(snapshot.nodes[0]?.position).toEqual({ x: 40, y: 80 });

    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(1);
    expect(saved[0]?.mapId).toBe(MAP_A);
    expect(saved[0]?.nodeIds).toEqual(["part-1"]);
  });

  it("does not save a previous visit after bank links were stamped", async () => {
    setMapSaveImplForTests(async (mapId, snapshot) => {
      const nodes = snapshot.nodes.map((node) => ({
        ...node,
        partId: "bank-1",
        data: { ...(node.data as object), partId: "bank-1" },
      }));
      saved.push({
        mapId,
        nodeIds: nodes.map((node) => node.id),
        names: nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot, nodes };
    });

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await saveLeavingMap(MAP_A);

    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [],
      edges: [],
      hydrated: false,
    });
    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(1);
  });

  it("does not save a previous visit after the earlier leave save failed", async () => {
    setMapSaveImplForTests(async () => {
      throw new Error("save failed");
    });

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await saveLeavingMap(MAP_A);

    setMapSaveImplForTests(async (mapId, snapshot) => {
      saved.push({
        mapId,
        nodeIds: snapshot.nodes.map((node) => node.id),
        names: snapshot.nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot };
    });

    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [],
      edges: [],
      hydrated: false,
    });
    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(0);
  });

  it("sends no save when leaving a map that was opened and not edited", async () => {
    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(
      MAP_A,
      [{ ...part("part-1", "Critic"), measured: { width: 120, height: 80 } } as WorkshopNode],
      []
    );

    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(0);
  });

  it("does not save an empty map id or a store that is not hydrated", async () => {
    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [part("part-1", "Critic")],
      hydrated: true,
    });
    await saveLeavingMap("");
    await saveLeavingMap(MAP_A);

    useWorkingStore.getState().setState({
      mapId: MAP_A,
      nodes: [part("part-1", "Critic")],
      hydrated: false,
    });
    publishLiveCanvas(MAP_A, [part("part-1", "Critic")], []);
    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(0);
  });

  it("does not write a finished save of map A into map B", async () => {
    hydrate(MAP_B, [part("part-b", "Exile")]);

    applySavedMapToStore(MAP_A, {
      id: MAP_A,
      title: "",
      nodes: [part("part-a", "Critic")],
      edges: [],
      sidebarImpressions: {},
    });

    expect(useWorkingStore.getState().mapId).toBe(MAP_B);
    expect(useWorkingStore.getState().nodes.map((node) => node.id)).toEqual([
      "part-b",
    ]);
  });

  it("keeps edits made while a save is running and still applies bank links", async () => {
    hydrate(MAP_A, [part("part-1", "Critic")]);
    const newer = [part("part-1", "Critic"), part("part-2", "Firefighter")];
    publishLiveCanvas(MAP_A, newer, []);
    useWorkingStore.getState().setState({ nodes: newer });

    applySavedMapToStore(
      MAP_A,
      {
        id: MAP_A,
        title: "",
        nodes: [part("part-1", "Critic", { partId: "bank-1" })],
        edges: [],
        sidebarImpressions: {},
      },
      [part("part-1", "Critic")]
    );

    const nodes = useWorkingStore.getState().nodes;
    expect(nodes.map((node) => node.id)).toEqual(["part-1", "part-2"]);
    expect((nodes[0] as { partId?: string }).partId).toBe("bank-1");
  });

  it("lets a quick return wait for the leave save of that same map", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    setMapSaveImplForTests(async (mapId, snapshot) => {
      await gate;
      saved.push({
        mapId,
        nodeIds: snapshot.nodes.map((node) => node.id),
        names: snapshot.nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot };
    });

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    const leaving = saveLeavingMap(MAP_A);
    const returned = waitForMapSave(MAP_A).then(() => saved.map((entry) => entry.nodeIds));

    expect(saved).toHaveLength(0);
    release?.();
    await leaving;
    await expect(returned).resolves.toEqual([["part-1", "part-2"]]);
  });

  it("runs saves for one map one at a time with the newest snapshot last", async () => {
    const order: string[][] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    setMapSaveImplForTests(async (mapId, snapshot) => {
      order.push(snapshot.nodes.map((node) => node.id));
      if (order.length === 1) await firstGate;
      return { id: mapId, ...snapshot };
    });

    const first = enqueueMapSave({
      mapId: MAP_A,
      hydrated: true,
      title: "",
      nodes: [part("part-1", "One")],
      edges: [],
      sidebarImpressions: {},
    });
    const second = enqueueMapSave({
      mapId: MAP_A,
      hydrated: true,
      title: "",
      nodes: [part("part-1", "One"), part("part-2", "Two")],
      edges: [],
      sidebarImpressions: {},
    });

    await vi.waitFor(() => expect(order).toHaveLength(1));
    releaseFirst?.();
    await Promise.all([first, second]);
    expect(order).toEqual([["part-1"], ["part-1", "part-2"]]);
  });

  it("wires leave-save, load-wait, and same-map save guards into the workspace", () => {
    const canvasClient = readFileSync(
      path.resolve(__dirname, "../../components/CanvasClient.tsx"),
      "utf8"
    );
    const canvas = readFileSync(
      path.resolve(__dirname, "../../components/Canvas.tsx"),
      "utf8"
    );
    const saveMap = readFileSync(
      path.resolve(__dirname, "../hooks/useSaveMap.ts"),
      "utf8"
    );
    const autoSave = readFileSync(
      path.resolve(__dirname, "../hooks/useAutoSave.ts"),
      "utf8"
    );
    const loadMap = readFileSync(
      path.resolve(__dirname, "../hooks/useLoadMap.ts"),
      "utf8"
    );
    const flow = readFileSync(
      path.resolve(__dirname, "../useFlowNodes.ts"),
      "utf8"
    );

    expect(canvasClient).toContain("useSaveMapOnLeave");
    expect(canvasClient.indexOf("useSaveMapOnLeave")).toBeLessThan(
      canvasClient.indexOf("Clear the store when leaving this map")
    );
    expect(canvas).not.toContain("useAutoSave");
    expect(saveMap).toContain("saveWorkingMap");
    expect(saveMap).not.toContain("setState({\n          nodes: data.nodes");
    expect(autoSave).toContain("saveWorkingMap");
    expect(autoSave).toContain("pagehide");
    expect(autoSave).toContain("visibilitychange");
    expect(autoSave).not.toContain("beforeunload");
    expect(autoSave).not.toContain("nodes: saved.nodes");
    expect(loadMap).toContain("waitForMapSave");
    expect(flow).toContain("publishLiveCanvas");
    expect(canvasClient).toContain("hydratedMapIdRef.current === data.id");
  });

  it("does not save again after a return visit reloads bank links", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    setMapSaveImplForTests(async (mapId, snapshot) => {
      await gate;
      const nodes = snapshot.nodes.map((node) => ({
        ...node,
        partId: "bank-1",
        data: { ...(node.data as object), partId: "bank-1" },
      }));
      saved.push({
        mapId,
        nodeIds: nodes.map((node) => node.id),
        names: nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot, nodes };
    });

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    const leaving = saveLeavingMap(MAP_A);

    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [],
      edges: [],
      hydrated: false,
    });

    release?.();
    await leaving;

    const reloaded = [
      { ...part("part-1", "Critic", { partId: "bank-1" }), partId: "bank-1" },
      { ...part("part-2", "New", { partId: "bank-1" }), partId: "bank-1" },
    ] as WorkshopNode[];
    useWorkingStore.getState().setState({
      mapId: MAP_A,
      nodes: reloaded,
      edges: [],
      sidebarImpressions: createEmptyImpressionGroups(),
      journalEntries: [],
      hydrated: true,
    });
    rememberLoadedMap(MAP_A);
    publishLiveCanvas(MAP_A, reloaded, []);

    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(1);
  });

  it("sends no exit save for an unchanged or unloaded map", async () => {
    const sent: string[] = [];
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: JSON.stringify({ nodes: snapshot.nodes.map((node) => node.id) }),
        bytes: 32,
        keepalive: true,
      }),
      async (_mapId, body) => {
        sent.push(body);
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    await flushExitSave(MAP_A);
    expect(sent).toHaveLength(0);

    useWorkingStore.getState().setState({ hydrated: false });
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await flushExitSave(MAP_A);
    expect(sent).toHaveLength(0);
  });

  it("sends a prepared exit save and does not send it again", async () => {
    const sent: Array<{ body: string; keepalive: boolean }> = [];
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 24,
        keepalive: true,
      }),
      async (_mapId, body, keepalive) => {
        sent.push({ body, keepalive });
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await prepareExitSave(MAP_A);
    await flushExitSave(MAP_A);
    await flushExitSave(MAP_A);

    expect(sent).toEqual([{ body: "part-1,part-2", keepalive: true }]);
  });

  it("does not save again on leave after the exit save already sent that snapshot", async () => {
    const sent: string[] = [];
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 24,
        keepalive: true,
      }),
      async (_mapId, body) => {
        sent.push(body);
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await flushExitSave(MAP_A);
    await saveLeavingMap(MAP_A);

    expect(sent).toEqual(["part-1,part-2"]);
    expect(saved).toHaveLength(0);
  });

  it("sends the newer snapshot when the page hides during an in-flight save", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent: string[] = [];
    setMapSaveImplForTests(async (mapId, snapshot) => {
      await gate;
      saved.push({
        mapId,
        nodeIds: snapshot.nodes.map((node) => node.id),
        names: snapshot.nodes.map((node) =>
          String((node.data as { name?: string } | undefined)?.name ?? "")
        ),
      });
      return { id: mapId, ...snapshot };
    });
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 32,
        keepalive: true,
      }),
      async (_mapId, body) => {
        sent.push(body);
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    const inFlight = saveWorkingMap(MAP_A);
    publishLiveCanvas(
      MAP_A,
      [part("part-1", "Critic"), part("part-2", "New"), part("part-3", "Later")],
      []
    );
    const exit = flushExitSave(MAP_A);
    release?.();
    await inFlight;
    await exit;

    expect(sent).toEqual(["part-1,part-2,part-3"]);
  });

  it("sends the exit save immediately while an earlier save is unanswered", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent: string[] = [];
    setMapSaveImplForTests(async () => {
      await gate;
      throw new StaleMapSaveError("superseded");
    });
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 32,
        keepalive: true,
      }),
      async (_mapId, body) => {
        sent.push(body);
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    const inFlight = saveWorkingMap(MAP_A);
    publishLiveCanvas(
      MAP_A,
      [part("part-1", "Critic"), part("part-2", "New"), part("part-3", "Later")],
      []
    );
    const exit = flushExitSave(MAP_A);
    await vi.waitFor(() => expect(sent).toEqual(["part-1,part-2,part-3"]));
    release?.();
    await inFlight.catch(() => undefined);
    await exit;

    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does not toast when this tab's own older save is superseded", async () => {
    let attempts = 0;
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 32,
        keepalive: true,
      }),
      async () => {
        attempts += 1;
        if (attempts === 1) throw new StaleMapSaveError("superseded");
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await flushExitSave(MAP_A);

    expect(attempts).toBe(2);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts once and stops saving after another tab changed the map", async () => {
    let saves = 0;
    setMapSaveImplForTests(async () => {
      saves += 1;
      throw new StaleMapSaveError("elsewhere");
    });
    setExitSaveImplForTests(
      async () => ({ body: "encrypted", bytes: 16, keepalive: true }),
      async () => {
        saves += 1;
        throw new StaleMapSaveError("elsewhere");
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await saveWorkingMap(MAP_A);
    publishLiveCanvas(
      MAP_A,
      [part("part-1", "Critic"), part("part-2", "New"), part("part-3", "Again")],
      []
    );
    await saveWorkingMap(MAP_A);
    await flushExitSave(MAP_A);

    expect(saves).toBe(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(MAP_CHANGED_ELSEWHERE);
  });

  it("sends again when the map changes during an in-flight exit save", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent: string[] = [];
    setExitSaveImplForTests(
      async (_mapId, snapshot) => ({
        body: snapshot.nodes.map((node) => node.id).join(","),
        bytes: 32,
        keepalive: true,
      }),
      async (_mapId, body) => {
        sent.push(body);
        if (sent.length === 1) await gate;
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    const first = flushExitSave(MAP_A);
    await vi.waitFor(() => expect(sent).toEqual(["part-1,part-2"]));
    publishLiveCanvas(
      MAP_A,
      [part("part-1", "Critic"), part("part-2", "New"), part("part-3", "Later")],
      []
    );
    const second = flushExitSave(MAP_A);
    release?.();
    await Promise.all([first, second]);

    expect(sent).toEqual(["part-1,part-2", "part-1,part-2,part-3"]);
  });

  it("sends an oversize exit body without keepalive and records the limit", async () => {
    const sent: boolean[] = [];
    setExitSaveImplForTests(
      async () => ({
        body: "encrypted",
        bytes: KEEPALIVE_BODY_LIMIT + 1,
        keepalive: false,
      }),
      async (_mapId, _body, keepalive) => {
        sent.push(keepalive);
      }
    );

    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    await flushExitSave(MAP_A);

    expect(sent).toEqual([false]);
    expect(lastExitSaveNote()).toContain("64 KiB");
    expect(keepaliveFits(KEEPALIVE_BODY_LIMIT)).toBe(true);
    expect(keepaliveFits(KEEPALIVE_BODY_LIMIT + 1)).toBe(false);
  });
});
