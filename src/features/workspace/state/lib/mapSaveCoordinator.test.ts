import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createEmptyImpressionGroups, useWorkingStore } from "../stores/useWorkingStore";
import {
  applySavedMapToStore,
  captureWorkingSnapshot,
  enqueueMapSave,
  noteWorkingMapState,
  rememberLoadedMap,
  resetMapSaveCoordinatorForTests,
  saveLeavingMap,
  setMapSaveImplForTests,
  waitForMapSave,
} from "./mapSaveCoordinator";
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
    clearLiveCanvas();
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
  });

  afterEach(() => {
    resetMapSaveCoordinatorForTests();
    clearLiveCanvas();
  });

  it("saves unsaved live canvas changes even if the store has not caught up", async () => {
    hydrate(MAP_A, [part("part-1", "Critic")]);
    const moved = [{ ...part("part-1", "Critic"), position: { x: 40, y: 80 } }];
    publishLiveCanvas(MAP_A, moved, []);

    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(1);
    expect(saved[0]?.mapId).toBe(MAP_A);
    expect(saved[0]?.nodeIds).toEqual(["part-1"]);
    const snapshot = captureWorkingSnapshot(MAP_A);
    expect(snapshot.nodes[0]?.position).toEqual({ x: 40, y: 80 });
  });

  it("still saves if the store was already cleared when leave runs", async () => {
    hydrate(MAP_A, [part("part-1", "Critic")]);
    publishLiveCanvas(MAP_A, [part("part-1", "Critic"), part("part-2", "New")], []);
    noteWorkingMapState(MAP_A);
    useWorkingStore.getState().setState({
      mapId: "",
      nodes: [],
      edges: [],
      hydrated: false,
    });

    await saveLeavingMap(MAP_A);

    expect(saved).toHaveLength(1);
    expect(saved[0]?.nodeIds).toEqual(["part-1", "part-2"]);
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
    expect(autoSave).not.toContain("nodes: saved.nodes");
    expect(loadMap).toContain("waitForMapSave");
    expect(flow).toContain("publishLiveCanvas");
  });
});
