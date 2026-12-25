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

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { getServerSession } from "next-auth";
import handler from "@/pages/api/maps/[id]";

const db = new PrismaClient();

const OWNER_EMAIL = "map-save-journals@test.parts";

const MAP_A_PART = "part-map-a";
const MAP_B_PART = "part-map-b";
const SIDEBAR_IMPRESSION = "side-impression-a";

let ownerId: string;
let mapAId: string;
let mapBId: string;
let mapAPayload: Awaited<ReturnType<typeof encryptCanvasSnapshot>>;

function snapshotFor(partId: string, title: string, sidebarId?: string): CanvasSnapshot {
  return {
    title,
    nodes: [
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
    ],
    edges: [],
    sidebarImpressions: sidebarId
      ? {
          emotion: {
            [sidebarId]: {
              id: sidebarId,
              label: "sidebar note",
              type: "emotion",
            },
          },
        }
      : {},
  };
}

async function encryptSnapshot(snapshot: CanvasSnapshot) {
  const masterKey = await generateMasterKey(true);
  const dek = await generateMapDek(true);
  const wrappedMapKey = await wrapMapDek(dek, masterKey);
  return encryptCanvasSnapshot(snapshot, dek, wrappedMapKey);
}

async function wipeOwner() {
  const user = await db.user.findUnique({
    where: { email: OWNER_EMAIL },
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

async function saveMap(mapId: string, payload: unknown) {
  const current = await db.map.findUnique({
    where: { id: mapId },
    select: { saveSeq: true },
  });
  const req = {
    method: "POST",
    query: { id: mapId },
    body: {
      ...(payload as object),
      saveSeq: 17,
      expectedSaveSeqs: [current?.saveSeq ?? 0],
    },
  } as unknown as NextApiRequest;
  const res = mockRes();
  await handler(req, res);
  return res;
}

beforeAll(async () => {
  await wipeOwner();
  const owner = await db.user.create({
    data: { email: OWNER_EMAIL, name: "Map Save Journals" },
  });
  ownerId = owner.id;
});

beforeEach(async () => {
  vi.mocked(getServerSession).mockResolvedValue({
    user: { id: ownerId },
  } as never);

  await db.journalEntry.deleteMany({ where: { userId: ownerId } });
  await db.edge.deleteMany({ where: { userId: ownerId } });
  await db.node.deleteMany({ where: { userId: ownerId } });
  await db.part.deleteMany({ where: { userId: ownerId } });
  await db.map.deleteMany({ where: { userId: ownerId } });

  mapAPayload = await encryptSnapshot(
    snapshotFor(MAP_A_PART, "Map A", SIDEBAR_IMPRESSION)
  );
  const mapBPayload = await encryptSnapshot(snapshotFor(MAP_B_PART, "Map B"));
  const mapA = await createEncryptedMap(db, ownerId, mapAPayload);
  const mapB = await createEncryptedMap(db, ownerId, mapBPayload);
  mapAId = mapA.id;
  mapBId = mapB.id;

  await db.journalEntry.createMany({
    data: [
      {
        userId: ownerId,
        nodeId: MAP_A_PART,
        mapId: mapAId,
        title: "Map A part journal",
        contentText: "keep-map-a",
      },
      {
        userId: ownerId,
        nodeId: MAP_B_PART,
        mapId: mapBId,
        title: "Map B part journal",
        contentText: "keep-map-b",
      },
      {
        userId: ownerId,
        nodeId: SIDEBAR_IMPRESSION,
        mapId: mapAId,
        title: "Sidebar impression journal",
        contentText: "keep-sidebar",
      },
      {
        userId: ownerId,
        nodeId: null,
        title: "Global journal",
        contentText: "keep-global",
      },
    ],
  });
});

afterAll(async () => {
  await wipeOwner();
  await db.$disconnect();
});

describe("saving a map does not delete journals", () => {
  it("keeps journals on other maps, sidebar impressions, and the global journal", async () => {
    const before = await db.journalEntry.findMany({
      where: { userId: ownerId },
      select: { id: true, nodeId: true, contentText: true },
    });
    expect(before).toHaveLength(4);

    const saved = await saveMap(mapAId, mapAPayload);
    expect(saved.statusCode).toBe(200);

    const after = await db.journalEntry.findMany({
      where: { userId: ownerId },
      select: { nodeId: true, contentText: true },
      orderBy: { contentText: "asc" },
    });

    expect(after.map((entry) => entry.contentText).sort()).toEqual([
      "keep-global",
      "keep-map-a",
      "keep-map-b",
      "keep-sidebar",
    ]);
    expect(after.find((entry) => entry.nodeId === MAP_B_PART)?.contentText).toBe(
      "keep-map-b"
    );
    expect(
      after.find((entry) => entry.nodeId === SIDEBAR_IMPRESSION)?.contentText
    ).toBe("keep-sidebar");
    expect(after.find((entry) => entry.nodeId === null)?.contentText).toBe(
      "keep-global"
    );
  });
});
