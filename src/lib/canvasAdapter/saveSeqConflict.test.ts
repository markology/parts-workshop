import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMasterKey, generateMapDek, wrapMapDek } from "@/lib/crypto/keys";
import { clearKeys, setMasterKey } from "@/lib/crypto/keyHolder";
import {
  clearCanvasAdapterMemory,
  claimSaveSeq,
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

describe("map save numbers across tabs and queued saves", () => {
  const fetchMock = vi.fn();
  let serverSeq = 1;
  let accepted: number[] = [];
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
        const body = JSON.parse(String(init.body)) as { saveSeq?: number };
        const seq = body.saveSeq ?? 0;
        if (seq <= serverSeq) {
          return new Response(JSON.stringify({ error: "Stale map save" }), {
            status: 409,
          });
        }
        serverSeq = seq;
        accepted.push(seq);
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

    await expect(saveCanvasMap(MAP_ID, snapshot("behind"))).rejects.toBeInstanceOf(
      StaleMapSaveError
    );
    await saveCanvasMap(MAP_ID, snapshot("behind-again")).catch(() => undefined);
    await saveCanvasMap(MAP_ID, snapshot("behind-again-2")).catch(() => undefined);

    expect(serverSeq).toBe(2);
    expect(accepted).toEqual([]);
  });

  it("drops this tab's own older save quietly and still accepts a later save", async () => {
    const olderSeq = claimSaveSeq(MAP_ID);
    const newerSeq = claimSaveSeq(MAP_ID);
    await saveCanvasMap(MAP_ID, snapshot("newer-own"), undefined, newerSeq);
    await expect(
      saveCanvasMap(MAP_ID, snapshot("older-own"), undefined, olderSeq)
    ).rejects.toMatchObject({ reason: "superseded" });

    expect(serverSeq).toBe(newerSeq);
    await saveCanvasMap(MAP_ID, snapshot("after-own"));
    expect(accepted.at(-1)).toBeGreaterThan(newerSeq);
  });

  it("keeps an older queued snapshot from taking a newer save number", async () => {
    const olderSnapshot = snapshot("older");
    const olderSeq = claimSaveSeq(MAP_ID);
    const newerSeq = claimSaveSeq(MAP_ID);
    const newerBody = JSON.stringify({
      ...(await encryptCanvasSnapshot(
        snapshot("newer"),
        await generateMapDek(true),
        wrappedMapKey
      )),
      saveSeq: newerSeq,
    });

    await sendEncryptedMapBody(MAP_ID, newerBody, false);
    await saveCanvasMap(MAP_ID, olderSnapshot, undefined, olderSeq).catch(
      () => undefined
    );

    const puts = fetchMock.mock.calls
      .filter((call) => call[1]?.method === "PUT")
      .map((call) => JSON.parse(String(call[1]?.body)).saveSeq as number);
    expect(puts).toHaveLength(2);
    expect(puts[1]).toBeLessThan(puts[0]);
    expect(serverSeq).toBe(puts[0]);
  });
});
