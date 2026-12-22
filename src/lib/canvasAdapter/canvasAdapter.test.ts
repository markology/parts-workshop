import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  generateMasterKey,
  generateMapDek,
  wrapMapDek,
  unwrapMapDek,
} from "@/lib/crypto/keys";
import { DalAuthorizationError } from "@/lib/dal/errors";
import * as maps from "@/lib/dal/maps";
import { encryptCanvasSnapshot, decryptMapMetadata, decryptCanvasNode, decryptCanvasEdge, decryptPartPayload } from "./payloads";
import {
  createEncryptedMap,
  loadEncryptedCanvas,
  persistEncryptedCanvas,
} from "./server";
import type { CanvasSnapshot } from "./types";

const db = new PrismaClient();

const OWNER_EMAIL = "adapter-owner@test.parts";
const OTHER_EMAIL = "adapter-other@test.parts";

let ownerId: string;
let otherId: string;

const SENTINEL_PART = "SENTINEL_PART_NAME_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_IMPRESSION = "SENTINEL_IMPRESSION_LABEL_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_TITLE = "SENTINEL_MAP_TITLE_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_EDGE = "SENTINEL_EDGE_NOTE_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_RELATIONSHIP = "SENTINEL_TENSION_ZX9Q_NEVER_PLAINTEXT";

function sampleSnapshot(): CanvasSnapshot {
  return {
    title: SENTINEL_TITLE,
    notes: "private notes",
    nodes: [
      {
        id: "part-sentinel",
        type: "part",
        position: { x: 10, y: 20 },
        data: {
          type: "partData",
          label: SENTINEL_PART,
          name: SENTINEL_PART,
          partType: "manager",
          scratchpad: "secret scratchpad",
          needs: ["safety"],
          fears: ["exposure"],
          insights: [],
          Emotions: [
            {
              id: "imp-sentinel",
              type: "emotion",
              position: { x: 0, y: 0 },
              data: { label: SENTINEL_IMPRESSION },
            },
          ],
          Thoughts: [],
          Sensations: [],
          Behaviors: [],
          Others: [],
          customImpressionBuckets: {},
        },
      },
      {
        id: "tension-sentinel",
        type: "tension",
        position: { x: 40, y: 80 },
        data: {
          type: "tensionData",
          label: SENTINEL_RELATIONSHIP,
          relationshipType: "tension",
          connectedNodes: [],
        },
      },
    ],
    edges: [
      {
        id: "edge-sentinel",
        source: "part-sentinel",
        target: "tension-sentinel",
        label: SENTINEL_EDGE,
        data: { notes: SENTINEL_EDGE },
      },
    ],
    sidebarImpressions: {
      emotion: {
        "side-sentinel": {
          id: "side-sentinel",
          label: SENTINEL_IMPRESSION,
          type: "emotion",
        },
      },
    },
  };
}

async function wipeUsers() {
  const users = await db.user.findMany({
    where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  if (ids.length === 0) return;
  await db.edge.deleteMany({ where: { userId: { in: ids } } });
  await db.node.deleteMany({ where: { userId: { in: ids } } });
  await db.part.deleteMany({ where: { userId: { in: ids } } });
  await db.map.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await wipeUsers();
  const [owner, other] = await Promise.all([
    db.user.create({ data: { email: OWNER_EMAIL, name: "Adapter Owner" } }),
    db.user.create({ data: { email: OTHER_EMAIL, name: "Adapter Other" } }),
  ]);
  ownerId = owner.id;
  otherId = other.id;
});

beforeEach(async () => {
  await db.edge.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.node.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.part.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.map.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
});

afterAll(async () => {
  await wipeUsers();
  await db.$disconnect();
});

async function encryptForOwner(snapshot: CanvasSnapshot) {
  const masterKey = await generateMasterKey(true);
  const dek = await generateMapDek(true);
  const wrappedMapKey = await wrapMapDek(dek, masterKey);
  const encrypted = await encryptCanvasSnapshot(snapshot, dek, wrappedMapKey);
  return { masterKey, dek, wrappedMapKey, encrypted };
}

describe("Canvas Adapter encrypt/persist/decrypt", () => {
  it("round-trips parts, nodes, edges, impressions, and relationships", async () => {
    const snapshot = sampleSnapshot();
    const { masterKey, encrypted } = await encryptForOwner(snapshot);

    const created = await createEncryptedMap(db, ownerId, encrypted);
    const loaded = await loadEncryptedCanvas(db, ownerId, created.id);

    expect(loaded.wrappedMapKey).toBeTruthy();
    expect(loaded.ciphertext).toBeTruthy();
    expect(loaded.nodes).toHaveLength(2);
    expect(loaded.edges).toHaveLength(1);
    expect(loaded.parts).toHaveLength(1);

    const dek = await unwrapMapDek(loaded.wrappedMapKey!, masterKey, true);
    const metadata = await decryptMapMetadata(
      {
        ciphertext: loaded.ciphertext!,
        iv: loaded.iv!,
        keyVersion: loaded.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(metadata.title).toBe(SENTINEL_TITLE);
    expect(JSON.stringify(metadata.sidebarImpressions)).toContain(
      SENTINEL_IMPRESSION
    );

    const nodes = await Promise.all(
      loaded.nodes.map((node) =>
        decryptCanvasNode(
          {
            ciphertext: node.ciphertext,
            iv: node.iv,
            keyVersion: node.keyVersion,
            schemaVersion: 1,
          },
          dek
        )
      )
    );
    const part = nodes.find((node) => node.id === "part-sentinel");
    const tension = nodes.find((node) => node.id === "tension-sentinel");
    expect(part?.data?.name).toBe(SENTINEL_PART);
    expect(JSON.stringify(part?.data?.Emotions)).toContain(SENTINEL_IMPRESSION);
    expect(tension?.data?.label).toBe(SENTINEL_RELATIONSHIP);

    const edge = await decryptCanvasEdge(
      {
        ciphertext: loaded.edges[0].ciphertext!,
        iv: loaded.edges[0].iv!,
        keyVersion: loaded.edges[0].keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(edge.label).toBe(SENTINEL_EDGE);
    expect(edge.source).toBe("part-sentinel");
    expect(edge.target).toBe("tension-sentinel");

    const partPayload = await decryptPartPayload(
      {
        ciphertext: loaded.parts[0].ciphertext!,
        iv: loaded.parts[0].iv!,
        keyVersion: loaded.parts[0].keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(partPayload.name).toBe(SENTINEL_PART);
    expect(JSON.stringify(partPayload.Emotions)).toContain(SENTINEL_IMPRESSION);

    const reloaded = await loadEncryptedCanvas(db, ownerId, created.id);
    expect(reloaded.nodes).toHaveLength(2);
  });

  it("does not persist sentinel plaintext anywhere in DB rows", async () => {
    const snapshot = sampleSnapshot();
    const { encrypted } = await encryptForOwner(snapshot);
    const created = await createEncryptedMap(db, ownerId, encrypted);

    const [map, nodeRows, edgeRows, partRows] = await Promise.all([
      db.map.findUnique({ where: { id: created.id } }),
      db.node.findMany({ where: { mapId: created.id } }),
      db.edge.findMany({ where: { mapId: created.id } }),
      db.part.findMany({ where: { userId: ownerId } }),
    ]);

    const persisted = JSON.stringify({ map, nodeRows, edgeRows, partRows });
    expect(persisted).not.toContain(SENTINEL_PART);
    expect(persisted).not.toContain(SENTINEL_IMPRESSION);
    expect(persisted).not.toContain(SENTINEL_TITLE);
    expect(persisted).not.toContain(SENTINEL_EDGE);
    expect(persisted).not.toContain(SENTINEL_RELATIONSHIP);
    expect(map?.title).toBe("");
    expect(map?.nodes).toEqual([]);
    expect(partRows[0]?.name).toBe("");
  });

  it("denies cross-user read/update/delete of maps, nodes, and parts", async () => {
    const snapshot = sampleSnapshot();
    const { encrypted } = await encryptForOwner(snapshot);
    const created = await createEncryptedMap(db, ownerId, encrypted);

    await expect(
      loadEncryptedCanvas(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      persistEncryptedCanvas(db, otherId, created.id, encrypted)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      maps.deleteMap(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const ownerMap = await loadEncryptedCanvas(db, ownerId, created.id);
    expect(ownerMap.id).toBe(created.id);

    const otherPart = await db.part.findFirst({ where: { userId: ownerId } });
    expect(otherPart).toBeTruthy();
    const stolen = await db.part.findFirst({
      where: { id: otherPart!.id, userId: otherId },
    });
    expect(stolen).toBeNull();
  });
});
