import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateMasterKey,
  generateMapDek,
  wrapMapDek,
} from "@/lib/crypto/keys";
import { clearKeys, setMasterKey } from "@/lib/crypto/keyHolder";
import { encryptCanvasSnapshot } from "./payloads";
import {
  clearCanvasAdapterMemory,
  loadCanvasMap,
  recalledWrappedMapKey,
  saveCanvasMap,
} from "./client";
import type { CanvasSnapshot, EncryptedCanvasRead } from "./types";

const MAP_ID = "map-cache-test";

function sampleSnapshot(): CanvasSnapshot {
  return {
    title: "Cached wrap map",
    nodes: [
      {
        id: "part-1",
        type: "part",
        position: { x: 0, y: 0 },
        data: { type: "partData", name: "Part 1", label: "Part 1" },
      },
    ],
    edges: [],
    sidebarImpressions: {},
  };
}

describe("Canvas Adapter wrappedMapKey cache", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    clearKeys();
    clearCanvasAdapterMemory();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    clearKeys();
    clearCanvasAdapterMemory();
    vi.unstubAllGlobals();
  });

  it("reuses a cached wrappedMapKey and skips GET before PUT", async () => {
    const masterKey = await generateMasterKey(true);
    setMasterKey(masterKey);
    const dek = await generateMapDek(true);
    const wrappedMapKey = await wrapMapDek(dek, masterKey);
    const snapshot = sampleSnapshot();
    const encrypted = await encryptCanvasSnapshot(
      snapshot,
      dek,
      wrappedMapKey
    );

    const record: EncryptedCanvasRead = {
      id: MAP_ID,
      wrappedMapKey,
      ciphertext: encrypted.map.ciphertext,
      iv: encrypted.map.iv,
      keyVersion: encrypted.map.keyVersion,
      schemaVersion: encrypted.map.schemaVersion,
      saveSeq: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isSample: false,
      nodes: encrypted.nodes.map((node) => ({
        id: `${MAP_ID}__${node.canvasId}`,
        kind: node.kind,
        partId: node.partCanvasId ? `${MAP_ID}__p__${node.partCanvasId}` : null,
        ciphertext: node.ciphertext,
        iv: node.iv,
        keyVersion: node.keyVersion,
        schemaVersion: node.schemaVersion,
      })),
      edges: [],
      parts: encrypted.parts.map((part) => ({
        id: `${MAP_ID}__p__${part.canvasId}`,
        ciphertext: part.ciphertext,
        iv: part.iv,
        keyVersion: part.keyVersion,
        schemaVersion: part.schemaVersion,
      })),
    };

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/keys") {
        return new Response(
          JSON.stringify({
            vaultTier: "STANDARD",
            keyVersion: 1,
            hasUserKey: true,
            masterKeyBase64: null,
            wrappedMasterKey: null,
            hasRecoveryKey: false,
            hasKmsWrap: true,
          }),
          { status: 200 }
        );
      }
      if (url === `/api/maps/${MAP_ID}` && (!init || init.method === undefined)) {
        return new Response(JSON.stringify(record), { status: 200 });
      }
      if (url === `/api/maps/${MAP_ID}` && init?.method === "PUT") {
        return new Response(JSON.stringify({ success: true, id: MAP_ID }), {
          status: 200,
        });
      }
      return new Response("not found", { status: 404 });
    });

    await loadCanvasMap(MAP_ID);
    expect(recalledWrappedMapKey(MAP_ID)).toBe(wrappedMapKey);

    fetchMock.mockClear();
    await saveCanvasMap(MAP_ID, snapshot);

    const mapCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes(`/api/maps/${MAP_ID}`)
    );
    expect(mapCalls).toHaveLength(1);
    expect(mapCalls[0]?.[1]).toMatchObject({ method: "PUT" });
  });
});
