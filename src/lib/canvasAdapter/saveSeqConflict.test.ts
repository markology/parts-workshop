import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMasterKey, generateMapDek, wrapMapDek } from "@/lib/crypto/keys";
import { clearKeys, setMasterKey } from "@/lib/crypto/keyHolder";
import {
  claimSaveSeq,
  clearCanvasAdapterMemory,
  expectedSaveSeqs,
  isMapSaveConflicted,
  rememberSaveSeq,
  rememberWrappedMapKey,
  saveCanvasMap,
  sendEncryptedMapBody,
  StaleMapSaveError,
} from "./client";
import { encryptCanvasSnapshot } from "./payloads";
import type { CanvasSnapshot } from "./types";

const MAP_ID = "map-seq-conflict";

function snapshot(name: string): CanvasSnapshot {
  return {
    title: "Seq map",
    nodes: [
      {
        id: "part-1",
        type: "part",
        position: { x: 0, y: 0 },
        data: { type: "partData", name, label: name },
      },
    ],
    edges: [],
    sidebarImpressions: {},
  };
}

describe("map save versions across tabs and queued saves", () => {
  const fetchMock = vi.fn();
  let serverSeq = 1;
  let accepted: string[] = [];
  let wrappedMapKey = "";

  beforeEach(async () => {
    clearKeys();
    clearCanvasAdapterMemory();
    serverSeq = 1;
    accepted = [];
    const masterKey = await generateMasterKey(true);
    setMasterKey(masterKey);
    const dek = await generateMapDek(true);
    wrappedMapKey = await wrapMapDek(dek, masterKey);
    rememberWrappedMapKey(MAP_ID, wrappedMapKey);
    rememberSaveSeq(MAP_ID, 1);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/parts" || url.startsWith("/api/parts")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === `/api/maps/${MAP_ID}` && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as {
          saveSeq?: number;
          expectedSaveSeqs?: number[];
          map?: { ciphertext?: string };
        };
        const expected = body.expectedSaveSeqs ?? [];
        if (!expected.includes(serverSeq)) {
          return new Response(
            JSON.stringify({ error: "Stale map save", currentSaveSeq: serverSeq }),
            { status: 409 }
          );
        }
        serverSeq = body.saveSeq ?? serverSeq;
        accepted.push(String(body.map?.ciphertext ?? ""));
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
  });

  afterEach(() => {
    clearKeys();
    clearCanvasAdapterMemory();
    vi.unstubAllGlobals();
  });

  it("does not let a tab that fell behind overwrite the newer map by retrying", async () => {
    serverSeq = 2;

    await expect(saveCanvasMap(MAP_ID, snapshot("behind"))).rejects.toMatchObject({
      reason: "elsewhere",
      currentSaveSeq: 2,
    });
    await saveCanvasMap(MAP_ID, snapshot("behind-again")).catch(() => undefined);
    await saveCanvasMap(MAP_ID, snapshot("behind-again-2")).catch(() => undefined);

    expect(serverSeq).toBe(2);
    expect(accepted).toEqual([]);
    expect(isMapSaveConflicted(MAP_ID)).toBe(true);
  });

  it("does not let prepared exit copies or quick edits climb past another tab", async () => {
    serverSeq = 12;
    rememberSaveSeq(MAP_ID, 10);

    claimSaveSeq(MAP_ID);
    claimSaveSeq(MAP_ID);
    claimSaveSeq(MAP_ID);
    expect(expectedSaveSeqs(MAP_ID)).toEqual([10]);

    await expect(saveCanvasMap(MAP_ID, snapshot("quiet"))).rejects.toMatchObject({
      reason: "elsewhere",
    });
    await expect(
      sendEncryptedMapBody(
        MAP_ID,
        JSON.stringify(
          await encryptCanvasSnapshot(snapshot("exit"), await generateMapDek(true), wrappedMapKey)
        ),
        true
      )
    ).rejects.toBeInstanceOf(StaleMapSaveError);

    expect(serverSeq).toBe(12);
    expect(accepted).toEqual([]);
    expect(isMapSaveConflicted(MAP_ID)).toBe(true);
  });

  it("drops this tab's own older save quietly and still accepts a later save", async () => {
    let releaseOlder: (() => void) | undefined;
    const olderGate = new Promise<void>((resolve) => {
      releaseOlder = resolve;
    });
    const inner = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { saveSeq?: number } : {};
      if (init?.method === "PUT" && body.saveSeq === olderSeq) await olderGate;
      return inner?.(input, init);
    });

    const olderSeq = claimSaveSeq(MAP_ID);
    const newerSeq = claimSaveSeq(MAP_ID);
    const older = saveCanvasMap(MAP_ID, snapshot("older-own"), undefined, olderSeq);
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some((call) => call[1]?.method === "PUT")).toBe(true)
    );
    await saveCanvasMap(MAP_ID, snapshot("newer-own"), undefined, newerSeq);
    releaseOlder?.();
    await expect(older).rejects.toMatchObject({ reason: "superseded" });

    expect(serverSeq).toBe(newerSeq);
    expect(isMapSaveConflicted(MAP_ID)).toBe(false);
    await saveCanvasMap(MAP_ID, snapshot("after-own"));
    expect(accepted).toHaveLength(2);
  });

  it("keeps an older queued snapshot from replacing a newer exit save", async () => {
    let releaseOlder: (() => void) | undefined;
    const olderGate = new Promise<void>((resolve) => {
      releaseOlder = resolve;
    });
    const olderSeq = claimSaveSeq(MAP_ID);
    const newerSeq = claimSaveSeq(MAP_ID);
    const inner = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { saveSeq?: number } : {};
      if (init?.method === "PUT" && body.saveSeq === olderSeq) await olderGate;
      return inner?.(input, init);
    });

    const older = saveCanvasMap(MAP_ID, snapshot("older"), undefined, olderSeq);
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some((call) => call[1]?.method === "PUT")).toBe(true)
    );
    const newerBody = JSON.stringify({
      ...(await encryptCanvasSnapshot(
        snapshot("newer"),
        await generateMapDek(true),
        wrappedMapKey
      )),
      saveSeq: newerSeq,
    });
    await sendEncryptedMapBody(MAP_ID, newerBody, false);
    releaseOlder?.();
    await older.catch(() => undefined);

    expect(serverSeq).toBe(newerSeq);
    expect(isMapSaveConflicted(MAP_ID)).toBe(false);
  });
});
