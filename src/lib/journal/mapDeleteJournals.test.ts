import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import type { NextApiRequest, NextApiResponse } from "next";
import {
  generateMasterKey,
  generateMapDek,
  wrapMapDek,
} from "@/lib/crypto/keys";
import { encryptCanvasSnapshot } from "@/lib/canvasAdapter/payloads";
import { createEncryptedMap } from "@/lib/canvasAdapter/server";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";
import {
  generateJournalDek,
  wrapJournalDek,
} from "@/lib/crypto/keys";
import { encryptPayload } from "@/lib/crypto/payload";
import { toJournalPayload } from "@/lib/journal/payload";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { getServerSession } from "next-auth";
import mapHandler from "@/pages/api/maps/[id]";
import journalHandler from "@/pages/api/journal/node/[nodeId]";

const db = new PrismaClient();

const OWNER_EMAIL = "map-delete-journals@test.parts";
const OTHER_EMAIL = "map-delete-journals-other@test.parts";

const MAP_A_PART = "part-map-a";
const MAP_B_PART = "part-map-b";
const SHARED_NODE = "shared-node-id";
const LEGACY_ONLY_ON_A = "legacy-only-on-a";

let ownerId: string;
let otherId: string;
let mapAId: string;
let mapBId: string;

function snapshotFor(partId: string, title: string, extraNodeId?: string): CanvasSnapshot {
  const nodes: CanvasSnapshot["nodes"] = [
    {
      id: partId,
      type: "part",
      position: { x: 10, y: 20 },
      data: {
        type: "partData",
        label: title,
        name: title,
        partType: "manager",
        Emotions: [],
        Thoughts: [],
        Sensations: [],
        Behaviors: [],
        Others: [],
        customImpressionBuckets: {},
      },
    },
  ];
  if (extraNodeId) {
    nodes.push({
      id: extraNodeId,
      type: "emotion",
      position: { x: 40, y: 50 },
      data: { label: extraNodeId },
    });
  }
  return {
    title,
    nodes,
    edges: [],
    sidebarImpressions: {},
  };
}

async function encryptSnapshot(snapshot: CanvasSnapshot) {
  const masterKey = await generateMasterKey(true);
  const dek = await generateMapDek(true);
  const wrappedMapKey = await wrapMapDek(dek, masterKey);
  return encryptCanvasSnapshot(snapshot, dek, wrappedMapKey);
}

async function wipeUser(email: string) {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!user) return;
  await db.journalEntry.deleteMany({ where: { userId: user.id } });
  await db.edge.deleteMany({ where: { userId: user.id } });
  await db.node.deleteMany({ where: { userId: user.id } });
  await db.part.deleteMany({ where: { userId: user.id } });
  await db.map.deleteMany({ where: { userId: user.id } });
  await db.userKey.deleteMany({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
}

function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string | string[]>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    setHeader(name: string, value: string | string[]) {
      this.headers[name] = value;
      return this;
    },
    end() {
      return this;
    },
  };
  return res as unknown as NextApiResponse & {
    statusCode: number;
    body: unknown;
  };
}

async function deleteMap(mapId: string) {
  const req = {
    method: "DELETE",
    query: { id: mapId },
  } as unknown as NextApiRequest;
  const res = mockRes();
  await mapHandler(req, res);
  return res;
}

async function saveNodeJournal(nodeId: string, mapId: string | undefined, text: string) {
  const masterKey = await generateMasterKey(true);
  const dek = await generateJournalDek(true);
  await wrapJournalDek(dek, masterKey);
  const encrypted = await encryptPayload(
    toJournalPayload({
      title: null,
      content: text,
      contentJson: { text },
      contentText: text,
      contentHtml: null,
      speakers: [],
    }),
    dek
  );
  const req = {
    method: "POST",
    query: { nodeId },
    body: {
      ...encrypted,
      createNewVersion: true,
      ...(mapId ? { mapId } : {}),
    },
  } as unknown as NextApiRequest;
  const res = mockRes();
  await journalHandler(req, res);
  return res;
}

beforeAll(async () => {
  await wipeUser(OWNER_EMAIL);
  await wipeUser(OTHER_EMAIL);
  const owner = await db.user.create({
    data: { email: OWNER_EMAIL, name: "Map Delete Journals" },
  });
  const other = await db.user.create({
    data: { email: OTHER_EMAIL, name: "Other Map Delete Journals" },
  });
  ownerId = owner.id;
  otherId = other.id;
});

beforeEach(async () => {
  vi.mocked(getServerSession).mockResolvedValue({
    user: { id: ownerId },
  } as never);

  await db.journalEntry.deleteMany({
    where: { userId: { in: [ownerId, otherId] } },
  });
  await db.edge.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.node.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.part.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.map.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });

  const mapA = await createEncryptedMap(
    db,
    ownerId,
    await encryptSnapshot(snapshotFor(MAP_A_PART, "Map A", LEGACY_ONLY_ON_A))
  );
  const mapB = await createEncryptedMap(
    db,
    ownerId,
    await encryptSnapshot(snapshotFor(MAP_B_PART, "Map B"))
  );
  mapAId = mapA.id;
  mapBId = mapB.id;

  await db.node.create({
    data: {
      id: `${mapAId}__${SHARED_NODE}`,
      mapId: mapAId,
      userId: ownerId,
      kind: "IMPRESSION",
      ciphertext: "cipher",
      iv: "iv",
    },
  });
  await db.node.create({
    data: {
      id: `${mapBId}__${SHARED_NODE}`,
      mapId: mapBId,
      userId: ownerId,
      kind: "IMPRESSION",
      ciphertext: "cipher",
      iv: "iv",
    },
  });

  const otherMap = await createEncryptedMap(
    db,
    otherId,
    await encryptSnapshot(snapshotFor("part-other", "Other map"))
  );

  await db.journalEntry.createMany({
    data: [
      {
        userId: ownerId,
        nodeId: MAP_A_PART,
        mapId: mapAId,
        contentText: "delete-map-a",
      },
      {
        userId: ownerId,
        nodeId: MAP_B_PART,
        mapId: mapBId,
        contentText: "keep-map-b",
      },
      {
        userId: ownerId,
        nodeId: null,
        contentText: "keep-global",
      },
      {
        userId: ownerId,
        nodeId: LEGACY_ONLY_ON_A,
        mapId: null,
        contentText: "delete-legacy-map-a",
      },
      {
        userId: ownerId,
        nodeId: SHARED_NODE,
        mapId: null,
        contentText: "keep-shared-null-map",
      },
      {
        userId: otherId,
        nodeId: "part-other",
        mapId: otherMap.id,
        contentText: "keep-other-user",
      },
    ],
  });
});

afterAll(async () => {
  await wipeUser(OWNER_EMAIL);
  await wipeUser(OTHER_EMAIL);
  await db.$disconnect();
});

describe("deleting a map deletes only that map's journals", () => {
  it("removes this map's journals and keeps the other map, global, shared-id, and other-user journals", async () => {
    const deleted = await deleteMap(mapAId);
    expect(deleted.statusCode).toBe(200);

    const remaining = await db.journalEntry.findMany({
      where: { userId: { in: [ownerId, otherId] } },
      select: { contentText: true, userId: true },
      orderBy: { contentText: "asc" },
    });

    expect(remaining.map((entry) => entry.contentText).sort()).toEqual([
      "keep-global",
      "keep-map-b",
      "keep-other-user",
      "keep-shared-null-map",
    ]);
  });

  it("stores mapId on a new node journal only when the user owns that map", async () => {
    const saved = await saveNodeJournal(MAP_B_PART, mapBId, "owned-map-journal");
    expect(saved.statusCode).toBe(200);
    const row = await db.journalEntry.findFirst({
      where: { userId: ownerId, contentText: null, nodeId: MAP_B_PART },
      orderBy: { createdAt: "desc" },
    });
    expect(row?.mapId).toBe(mapBId);

    const otherMap = await db.map.findFirst({ where: { userId: otherId } });
    const rejected = await saveNodeJournal(
      "foreign-node",
      otherMap!.id,
      "should-not-save"
    );
    expect(rejected.statusCode).toBe(404);
    const leaked = await db.journalEntry.findFirst({
      where: { userId: ownerId, nodeId: "foreign-node" },
    });
    expect(leaked).toBeNull();

    const existing = await db.journalEntry.create({
      data: {
        userId: ownerId,
        nodeId: MAP_B_PART,
        mapId: null,
        contentText: "legacy-map-b",
      },
    });
    const masterKey = await generateMasterKey(true);
    const dek = await generateJournalDek(true);
    await wrapJournalDek(dek, masterKey);
    const encrypted = await encryptPayload(
      toJournalPayload({
        title: null,
        content: "updated",
        contentJson: { text: "updated" },
        contentText: "updated",
        contentHtml: null,
        speakers: [],
      }),
      dek
    );
    const updateReq = {
      method: "POST",
      query: { nodeId: MAP_B_PART },
      body: {
        ...encrypted,
        entryId: existing!.id,
        createNewVersion: false,
        mapId: mapBId,
      },
    } as unknown as NextApiRequest;
    const updateRes = mockRes();
    await journalHandler(updateReq, updateRes);
    expect(updateRes.statusCode).toBe(200);
    const updated = await db.journalEntry.findUnique({
      where: { id: existing!.id },
    });
    expect(updated?.mapId).toBe(mapBId);
  });
});
