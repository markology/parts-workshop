import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  generateMasterKey,
  generatePartsBankDek,
  wrapPartsBankDek,
  unwrapPartsBankDek,
} from "@/lib/crypto/keys";
import { encryptPayload, decryptPayload } from "@/lib/crypto/payload";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import * as parts from "@/lib/dal/parts";
import * as userKeys from "@/lib/dal/userKeys";
import { createEncryptedMap, persistEncryptedCanvas } from "@/lib/canvasAdapter/server";
import { encryptCanvasSnapshot } from "@/lib/canvasAdapter/payloads";
import { generateMapDek, wrapMapDek } from "@/lib/crypto/keys";
import {
  createEncryptedBankPart,
  deleteEncryptedBankPart,
  getEncryptedBankPart,
  listEncryptedBank,
  updateEncryptedBankPart,
} from "./server";
import {
  extractPartsBankPayload,
  livingProfileIsEmpty,
  mergeBankPayload,
  toPartsBankPayload,
} from "./payload";
import { assertEncryptedBankWrite } from "./server";
import {
  bankLinkRemovedFromBank,
  resolveCanonicalBankId,
  snapshotHasUnlinkedNamedParts,
  stampBankPartIdOnNode,
  zeroMapDuplicateBankIds,
} from "./canonical";
import { filterAndSortPartsBank } from "./sort";
import {
  bankEntryToPartNodeData,
  fullImportPart,
  lightImportPart,
  workspaceHistoryChoice,
} from "./import";
import {
  fadePartPayload,
  mergePartPayloads,
  restorePartPayload,
  shiftPartPayload,
  splitPartPayloads,
} from "./transform";
import { buildWorkspaceSnapshotFromBankParts } from "./workspace";
import type { DecryptedPartsBankEntry } from "./types";
import type { PartsBankPayload } from "./types";
import type { CanvasSnapshot } from "@/lib/canvasAdapter/types";

const db = new PrismaClient();

const OWNER_EMAIL = "parts-bank-owner@test.parts";
const OTHER_EMAIL = "parts-bank-other@test.parts";

const SENTINEL_NAME = "SENTINEL_BANK_PART_NAME_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_IMPRESSION = "SENTINEL_BANK_IMPRESSION_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_SCRATCHPAD = "SENTINEL_BANK_SCRATCHPAD_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_NEED = "SENTINEL_BANK_NEED_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_FEAR = "SENTINEL_BANK_FEAR_ZX9Q_NEVER_PLAINTEXT";

let ownerId: string;
let otherId: string;

function samplePayload(): PartsBankPayload {
  return {
    v: 1,
    name: SENTINEL_NAME,
    label: SENTINEL_NAME,
    image: "data:image/png;base64,aaa",
    partType: "manager",
    customPartType: undefined,
    age: 12,
    gender: "unspecified",
    scratchpad: SENTINEL_SCRATCHPAD,
    needs: [SENTINEL_NEED],
    fears: [SENTINEL_FEAR],
    insights: ["stay curious"],
    Emotions: [
      {
        id: "imp-bank-sentinel",
        type: "emotion",
        data: { label: SENTINEL_IMPRESSION },
      },
    ],
    Thoughts: [],
    Sensations: [],
    Behaviors: [],
    Others: [],
    customImpressionBuckets: {},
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
  await db.userKey.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await wipeUsers();
  const [owner, other] = await Promise.all([
    db.user.create({ data: { email: OWNER_EMAIL, name: "Bank Owner" } }),
    db.user.create({ data: { email: OTHER_EMAIL, name: "Bank Other" } }),
  ]);
  ownerId = owner.id;
  otherId = other.id;
});

beforeEach(async () => {
  await db.edge.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.node.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.part.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.map.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
  await db.userKey.deleteMany({ where: { userId: { in: [ownerId, otherId] } } });
});

afterAll(async () => {
  await wipeUsers();
  await db.$disconnect();
});

async function ownerBankDek() {
  const masterKey = await generateMasterKey(true);
  const dek = await generatePartsBankDek(true);
  const wrappedPartsBankKey = await wrapPartsBankDek(dek, masterKey);
  await userKeys.upsertUserKey(db, ownerId, ownerId, {
    wrappedMasterKey: "{}",
    wrappedPartsBankKey,
  });
  return { masterKey, dek, wrappedPartsBankKey };
}

describe("Parts Bank encrypt/save/list/decrypt", () => {
  it("round-trips a bank profile through ciphertext storage", async () => {
    const { masterKey, dek, wrappedPartsBankKey } = await ownerBankDek();
    const payload = samplePayload();
    const encrypted = await encryptPayload(payload, dek);

    const created = await createEncryptedBankPart(db, ownerId, encrypted);
    const listed = await listEncryptedBank(db, ownerId);
    expect(listed.wrappedPartsBankKey).toBe(wrappedPartsBankKey);
    expect(listed.parts).toHaveLength(1);
    expect(listed.parts[0]?.id).toBe(created.id);

    const unwrapped = await unwrapPartsBankDek(
      listed.wrappedPartsBankKey!,
      masterKey,
      true
    );
    const decrypted = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: listed.parts[0]!.ciphertext,
        iv: listed.parts[0]!.iv,
        keyVersion: listed.parts[0]!.keyVersion,
        schemaVersion: 1,
      },
      unwrapped
    );
    expect(decrypted).toEqual(payload);
  });

  it("does not persist sentinel plaintext in Part rows", async () => {
    const { dek } = await ownerBankDek();
    const encrypted = await encryptPayload(samplePayload(), dek);
    await createEncryptedBankPart(db, ownerId, encrypted);

    const rows = await db.part.findMany({ where: { userId: ownerId } });
    const persisted = JSON.stringify(rows);
    expect(persisted).not.toContain(SENTINEL_NAME);
    expect(persisted).not.toContain(SENTINEL_IMPRESSION);
    expect(persisted).not.toContain(SENTINEL_SCRATCHPAD);
    expect(persisted).not.toContain(SENTINEL_NEED);
    expect(persisted).not.toContain(SENTINEL_FEAR);
    expect(rows[0]?.name).toBe("");
    expect(rows[0]?.scratchpad).toBeNull();
    expect(rows[0]?.needs).toEqual([]);
    expect(rows[0]?.scope).toBe("BANK");
    expect(JSON.stringify(encrypted)).not.toContain(SENTINEL_NAME);
  });
});

describe("Light vs Full import", () => {
  it("light import carries only core identity", () => {
    const imported = lightImportPart(samplePayload(), "bank-part-1");
    expect(imported.partId).toBe("bank-part-1");
    expect(imported.name).toBe(SENTINEL_NAME);
    expect(imported.label).toBe(SENTINEL_NAME);
    expect(imported.image).toBe("data:image/png;base64,aaa");
    expect(imported.partType).toBe("manager");
    expect(imported.age).toBe(12);
    expect(imported.gender).toBe("unspecified");
    expect(imported.scratchpad).toBe("");
    expect(imported.needs).toEqual([]);
    expect(imported.fears).toEqual([]);
    expect(imported.insights).toEqual([]);
    expect(imported.Emotions).toEqual([]);
    expect(imported.Thoughts).toEqual([]);
    expect(imported.Sensations).toEqual([]);
    expect(imported.Behaviors).toEqual([]);
    expect(imported.Others).toEqual([]);
    expect(imported.customImpressionBuckets).toEqual({});
    expect(JSON.stringify(imported)).not.toContain(SENTINEL_IMPRESSION);
    expect(JSON.stringify(imported)).not.toContain(SENTINEL_SCRATCHPAD);
  });

  it("does not let a Light-imported empty profile wipe the bank copy", () => {
    const existing = samplePayload();
    const light = lightImportPart(existing, "bank-part-1");
    const merged = mergeBankPayload(
      {
        v: 1,
        name: light.name,
        label: light.label,
        image: light.image,
        partType: light.partType,
        scratchpad: light.scratchpad,
        needs: light.needs,
        fears: light.fears,
        insights: light.insights,
        Emotions: light.Emotions,
        Thoughts: light.Thoughts,
        Sensations: light.Sensations,
        Behaviors: light.Behaviors,
        Others: light.Others,
        customImpressionBuckets: light.customImpressionBuckets,
      },
      existing
    );
    expect(livingProfileIsEmpty(merged)).toBe(false);
    expect(merged.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(merged.needs).toEqual([SENTINEL_NEED]);
    expect(JSON.stringify(merged.Emotions)).toContain(SENTINEL_IMPRESSION);
  });

  it("full import carries identity plus living profile", () => {
    const imported = fullImportPart(samplePayload(), "bank-part-1");
    expect(imported.name).toBe(SENTINEL_NAME);
    expect(imported.partType).toBe("manager");
    expect(imported.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(imported.needs).toEqual([SENTINEL_NEED]);
    expect(imported.fears).toEqual([SENTINEL_FEAR]);
    expect(imported.insights).toEqual(["stay curious"]);
    expect(JSON.stringify(imported.Emotions)).toContain(SENTINEL_IMPRESSION);
  });

  it("maps a decrypted bank entry onto PartNode data without inventing empty fields", () => {
    const mapped = bankEntryToPartNodeData(samplePayload(), "bank-part-1");
    expect(mapped.type).toBe("partData");
    expect(mapped.partId).toBe("bank-part-1");
    expect(mapped.name).toBe(SENTINEL_NAME);
    expect(mapped.image).toBe("data:image/png;base64,aaa");
    expect(mapped.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(JSON.stringify(mapped.Emotions)).toContain(SENTINEL_IMPRESSION);

    const empty = bankEntryToPartNodeData(
      { v: 1, name: "Quiet part" },
      "bank-part-empty"
    );
    expect(empty.image).toBeUndefined();
    expect(empty.scratchpad).toBe("");
    expect(empty.Emotions).toEqual([]);
  });

  it("keeps pinned and moodTheme when a map autosave omits them", () => {
    const existing = {
      ...samplePayload(),
      pinned: true,
      moodTheme: "sunrise",
      imageUrl: "https://example.com/part.png",
    };
    const incoming = extractPartsBankPayload({
      id: "node-1",
      type: "part",
      data: {
        name: SENTINEL_NAME,
        label: SENTINEL_NAME,
        partType: "manager",
        scratchpad: SENTINEL_SCRATCHPAD,
        needs: [SENTINEL_NEED],
        fears: [SENTINEL_FEAR],
      },
    });
    const merged = mergeBankPayload(incoming, existing);
    expect(merged.pinned).toBe(true);
    expect(merged.moodTheme).toBe("sunrise");
    expect(merged.imageUrl).toBe("https://example.com/part.png");
  });
});

describe("Parts Bank cross-user isolation", () => {
  it("prevents user B from listing, reading, updating, or deleting user A's entries", async () => {
    const { dek } = await ownerBankDek();
    const encrypted = await encryptPayload(samplePayload(), dek);
    const created = await createEncryptedBankPart(db, ownerId, encrypted);

    const otherList = await listEncryptedBank(db, otherId);
    expect(otherList.parts).toHaveLength(0);

    await expect(
      getEncryptedBankPart(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      updateEncryptedBankPart(db, otherId, created.id, encrypted)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      deleteEncryptedBankPart(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      parts.getBankPart(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const stillThere = await getEncryptedBankPart(db, ownerId, created.id);
    expect(stillThere.id).toBe(created.id);
  });
});

describe("Parts Bank map compatibility", () => {
  it("keeps imported map nodes after the bank entry is deleted", async () => {
    const { dek } = await ownerBankDek();
    const encryptedBank = await encryptPayload(samplePayload(), dek);
    const bankPart = await createEncryptedBankPart(db, ownerId, encryptedBank);

    const masterKey = await generateMasterKey(true);
    const mapDek = await generateMapDek(true);
    const wrappedMapKey = await wrapMapDek(mapDek, masterKey);
    const snapshot: CanvasSnapshot = {
      title: "Second map",
      nodes: [
        {
          id: "imported-part",
          type: "part",
          partId: bankPart.id,
          position: { x: 0, y: 0 },
          data: {
            type: "partData",
            partId: bankPart.id,
            name: SENTINEL_NAME,
            label: SENTINEL_NAME,
            Emotions: samplePayload().Emotions,
          },
        },
      ],
      edges: [],
      sidebarImpressions: {},
    };
    const encryptedMap = await encryptCanvasSnapshot(
      snapshot,
      mapDek,
      wrappedMapKey
    );
    expect(encryptedMap.nodes[0]?.bankPartId).toBe(bankPart.id);

    const createdMap = await createEncryptedMap(db, ownerId, encryptedMap);
    await persistEncryptedCanvas(db, ownerId, createdMap.id, encryptedMap);

    const nodeBefore = await db.node.findFirst({
      where: { mapId: createdMap.id },
    });
    expect(nodeBefore?.bankPartId).toBe(bankPart.id);
    expect(nodeBefore?.partId).toBe(`${createdMap.id}__p__imported-part`);

    await deleteEncryptedBankPart(db, ownerId, bankPart.id);

    const nodeAfter = await db.node.findFirst({
      where: { mapId: createdMap.id },
    });
    expect(nodeAfter).toBeTruthy();
    expect(nodeAfter?.bankPartId).toBeNull();
    expect(nodeAfter?.ciphertext).toBeTruthy();

    const mapScoped = await db.part.findUnique({
      where: { id: `${createdMap.id}__p__imported-part` },
    });
    expect(mapScoped?.scope).toBe("MAP");
    expect(mapScoped?.ciphertext).toBeTruthy();
  });

  it("extracts a bank payload from a canvas part node", () => {
    const payload = extractPartsBankPayload({
      id: "canvas-1",
      type: "part",
      data: {
        name: "Inner Critic",
        label: "Inner Critic",
        partType: "manager",
        needs: ["rest"],
      },
    });
    expect(payload.name).toBe("Inner Critic");
    expect(payload.needs).toEqual(["rest"]);
  });
});

describe("Permanently deleted map parts", () => {
  it("does not treat a removed bank link as a new part to save again", () => {
    const removed = {
      id: "canvas-rage",
      type: "part",
      partId: "bank-rage",
      data: { name: "Rage", label: "Rage", partId: "bank-rage" },
    };
    expect(bankLinkRemovedFromBank(removed, new Set(["bank-other"]))).toBe(true);
    expect(bankLinkRemovedFromBank(removed, new Set(["bank-rage"]))).toBe(false);

    const neverSaved = {
      id: "canvas-new",
      type: "part",
      data: { name: "New part", label: "New part" },
    };
    expect(bankLinkRemovedFromBank(neverSaved, new Set())).toBe(false);

    const canvasIdOnly = {
      id: "canvas-new",
      type: "part",
      partId: "canvas-new",
      data: { name: "New part", label: "New part", partId: "canvas-new" },
    };
    expect(bankLinkRemovedFromBank(canvasIdOnly, new Set())).toBe(false);
  });

  it("keeps the map node and does not recreate the bank row when the map is saved again", async () => {
    const { dek } = await ownerBankDek();
    const bankPart = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(samplePayload(), dek)
    );
    const map = await persistMapWithBankPart(
      "Still usable",
      "kept-node",
      bankPart.id,
      { name: SENTINEL_NAME, label: SENTINEL_NAME, partId: bankPart.id }
    );

    await deleteEncryptedBankPart(db, ownerId, bankPart.id);
    expect(await db.part.findUnique({ where: { id: bankPart.id } })).toBeNull();

    const node = await db.node.findFirst({ where: { mapId: map.id } });
    expect(node?.bankPartId).toBeNull();
    expect(node?.ciphertext).toBeTruthy();

    const masterKey = await generateMasterKey(true);
    const mapDek = await generateMapDek(true);
    const wrappedMapKey = await wrapMapDek(mapDek, masterKey);
    const savedAgain = await encryptCanvasSnapshot(
      {
        title: "Still usable",
        nodes: [
          {
            id: "kept-node",
            type: "part",
            partId: bankPart.id,
            position: { x: 0, y: 0 },
            data: {
              type: "partData",
              partId: bankPart.id,
              name: SENTINEL_NAME,
              label: SENTINEL_NAME,
            },
          },
        ],
        edges: [],
        sidebarImpressions: {},
      },
      mapDek,
      wrappedMapKey
    );
    await persistEncryptedCanvas(db, ownerId, map.id, savedAgain);

    const listed = await listEncryptedBank(db, ownerId);
    expect(listed.parts.some((part) => part.id === bankPart.id)).toBe(false);

    const nodeAfter = await db.node.findFirst({ where: { mapId: map.id } });
    expect(nodeAfter).toBeTruthy();
    expect(nodeAfter?.ciphertext).toBeTruthy();
    expect(nodeAfter?.bankPartId).toBeNull();
    expect(
      bankLinkRemovedFromBank(
        {
          id: "kept-node",
          type: "part",
          partId: bankPart.id,
          data: { name: SENTINEL_NAME, partId: bankPart.id },
        },
        new Set(listed.parts.map((part) => part.id))
      )
    ).toBe(true);
  });
});

describe("Parts Bank missing entry", () => {
  it("returns not found for unknown bank ids", async () => {
    await expect(
      getEncryptedBankPart(db, ownerId, "missing-bank-part")
    ).rejects.toBeInstanceOf(DalNotFoundError);
  });
});

async function persistMapWithBankPart(
  mapTitle: string,
  canvasId: string,
  bankPartId: string,
  nodeData: Record<string, unknown>
) {
  const masterKey = await generateMasterKey(true);
  const mapDek = await generateMapDek(true);
  const wrappedMapKey = await wrapMapDek(mapDek, masterKey);
  const snapshot: CanvasSnapshot = {
    title: mapTitle,
    nodes: [
      {
        id: canvasId,
        type: "part",
        partId: bankPartId,
        position: { x: 0, y: 0 },
        data: {
          type: "partData",
          partId: bankPartId,
          ...nodeData,
        },
      },
    ],
    edges: [],
    sidebarImpressions: {},
  };
  const encryptedMap = await encryptCanvasSnapshot(
    snapshot,
    mapDek,
    wrappedMapKey
  );
  const createdMap = await createEncryptedMap(db, ownerId, encryptedMap);
  await persistEncryptedCanvas(db, ownerId, createdMap.id, encryptedMap);
  return createdMap;
}

describe("Canonical Parts Bank auto-save", () => {
  it("keeps one bank entry when the same part is imported onto two maps", async () => {
    const { dek } = await ownerBankDek();
    const encryptedBank = await encryptPayload(samplePayload(), dek);
    const bankPart = await createEncryptedBankPart(db, ownerId, encryptedBank);

    const first = await persistMapWithBankPart(
      "First map",
      "part-a",
      bankPart.id,
      { name: SENTINEL_NAME, label: SENTINEL_NAME }
    );
    const second = await persistMapWithBankPart(
      "Second map",
      "part-b",
      bankPart.id,
      { name: SENTINEL_NAME, label: SENTINEL_NAME }
    );

    const listed = await listEncryptedBank(db, ownerId);
    expect(listed.parts).toHaveLength(1);
    expect(listed.parts[0]?.id).toBe(bankPart.id);
    expect(listed.parts[0]?.appearanceCount).toBe(2);
    expect(listed.parts[0]?.mapIds.sort()).toEqual([first.id, second.id].sort());

    const bankRows = await db.part.findMany({
      where: { userId: ownerId, scope: "BANK" },
    });
    expect(bankRows).toHaveLength(1);

    const nodes = await db.node.findMany({
      where: { userId: ownerId, bankPartId: bankPart.id },
    });
    expect(nodes).toHaveLength(2);
  });

  it("does not create a second bank id when a linked Light import autosaves", () => {
    const existing: DecryptedPartsBankEntry[] = [
      {
        ...samplePayload(),
        partId: "canonical-bank-1",
        appearanceCount: 1,
        mapIds: ["map-1"],
        status: "ACTIVE",
        fadedAt: null,
        updatedAt: "2026-12-22T00:00:00.000Z",
      },
    ];
    const lightNode = stampBankPartIdOnNode(
      {
        id: "imported",
        type: "part",
        data: {
          type: "partData",
          name: SENTINEL_NAME,
          label: SENTINEL_NAME,
          partType: "manager",
        },
      },
      "canonical-bank-1"
    );
    expect(resolveCanonicalBankId(lightNode, existing)).toBe("canonical-bank-1");
    expect(
      snapshotHasUnlinkedNamedParts({
        title: "Second map",
        nodes: [lightNode],
        edges: [],
        sidebarImpressions: {},
      })
    ).toBe(false);
  });

  it("links an unlinked named part by name and type without inventing a new id", () => {
    const existing: DecryptedPartsBankEntry[] = [
      {
        ...samplePayload(),
        partId: "canonical-bank-1",
        appearanceCount: 1,
        mapIds: ["map-1"],
        status: "ACTIVE",
        fadedAt: null,
        updatedAt: "2026-12-22T00:00:00.000Z",
      },
    ];
    const unlinked = {
      id: "legacy-part",
      type: "part",
      data: {
        type: "partData",
        name: SENTINEL_NAME,
        label: SENTINEL_NAME,
        partType: "manager",
      },
    };
    expect(resolveCanonicalBankId(unlinked, existing)).toBe("canonical-bank-1");
    expect(
      snapshotHasUnlinkedNamedParts({
        title: "Legacy map",
        nodes: [unlinked],
        edges: [],
        sidebarImpressions: {},
      })
    ).toBe(true);
    const linked = stampBankPartIdOnNode(unlinked, "canonical-bank-1");
    expect(resolveCanonicalBankId(linked, existing)).toBe("canonical-bank-1");
    expect(
      snapshotHasUnlinkedNamedParts({
        title: "Legacy map",
        nodes: [linked],
        edges: [],
        sidebarImpressions: {},
      })
    ).toBe(false);
  });

  it("does not let a Light-imported empty profile overwrite stored living fields", async () => {
    const { dek } = await ownerBankDek();
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(samplePayload(), dek)
    );
    const light = lightImportPart(samplePayload(), created.id);
    const merged = mergeBankPayload(
      extractPartsBankPayload({
        id: "light-copy",
        type: "part",
        partId: created.id,
        data: light,
      }),
      samplePayload()
    );
    expect(livingProfileIsEmpty(merged)).toBe(false);
    expect(merged.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(merged.insights).toEqual(["stay curious"]);
    expect(merged.needs).toEqual([SENTINEL_NEED]);
    expect(merged.fears).toEqual([SENTINEL_FEAR]);

    await updateEncryptedBankPart(
      db,
      ownerId,
      created.id,
      await encryptPayload(merged, dek)
    );
    const stored = await getEncryptedBankPart(db, ownerId, created.id);
    const decrypted = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: stored.ciphertext!,
        iv: stored.iv!,
        keyVersion: stored.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(decrypted.insights).toEqual(["stay curious"]);
    expect(JSON.stringify(decrypted.Emotions)).toContain(SENTINEL_IMPRESSION);
  });
});

describe("Parts Bank usage count and sorting", () => {
  const entries: DecryptedPartsBankEntry[] = [
    {
      v: 1,
      name: "zeta",
      partId: "z",
      appearanceCount: 1,
      mapIds: ["map-z"],
      status: "ACTIVE",
      fadedAt: null,
      updatedAt: "2026-12-20T00:00:00.000Z",
    },
    {
      v: 1,
      name: "Alpha",
      partId: "a",
      appearanceCount: 3,
      mapIds: ["map-a", "map-b", "map-c"],
      status: "ACTIVE",
      fadedAt: null,
      updatedAt: "2026-12-21T00:00:00.000Z",
    },
    {
      v: 1,
      name: "beta",
      partId: "b",
      appearanceCount: 3,
      mapIds: ["map-d", "map-e", "map-f"],
      status: "ACTIVE",
      fadedAt: null,
      updatedAt: "2026-12-22T00:00:00.000Z",
    },
  ];

  it("sorts Recent by updatedAt descending", () => {
    expect(filterAndSortPartsBank(entries, "", "recent").map((e) => e.partId)).toEqual([
      "b",
      "a",
      "z",
    ]);
  });

  it("sorts Most used by map count, then updatedAt", () => {
    expect(
      filterAndSortPartsBank(entries, "", "most-used").map((e) => e.partId)
    ).toEqual(["b", "a", "z"]);
  });

  it("sorts A–Z by decrypted name, case-insensitive", () => {
    expect(filterAndSortPartsBank(entries, "", "az").map((e) => e.partId)).toEqual([
      "a",
      "b",
      "z",
    ]);
  });

  it("drops zero-map duplicates that share a canonical name and type", () => {
    const richer: DecryptedPartsBankEntry = {
      ...samplePayload(),
      partId: "keep-me",
      appearanceCount: 1,
      mapIds: ["map-1"],
      status: "ACTIVE",
      fadedAt: null,
      updatedAt: "2026-12-22T00:00:00.000Z",
    };
    const orphan: DecryptedPartsBankEntry = {
      ...samplePayload(),
      partId: "drop-me",
      appearanceCount: 0,
      mapIds: [],
      status: "ACTIVE",
      fadedAt: null,
      updatedAt: "2026-12-21T00:00:00.000Z",
    };
    expect(zeroMapDuplicateBankIds([richer, orphan])).toEqual(["drop-me"]);
  });

  it("composes search with sort", () => {
    expect(
      filterAndSortPartsBank(entries, "a", "az").map((e) => e.partId)
    ).toEqual(["a", "b", "z"]);
    expect(
      filterAndSortPartsBank(entries, "alp", "recent").map((e) => e.partId)
    ).toEqual(["a"]);
  });
});

const SENTINEL_NOTE = "SENTINEL_TRANSFORM_NOTE_ZX9Q_NEVER_PLAINTEXT";
const SENTINEL_HISTORY = "SENTINEL_TRANSFORM_HISTORY_ZX9Q_NEVER_PLAINTEXT";

describe("Start a workspace from Parts Bank", () => {
  it("pre-populates Light and Full imports with the same canonical bank ids", async () => {
    const { dek } = await ownerBankDek();
    const first = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        { ...samplePayload(), name: "Light Source", label: "Light Source" },
        dek
      )
    );
    const second = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        {
          ...samplePayload(),
          name: "Full Source",
          label: "Full Source",
          partType: "exile",
        },
        dek
      )
    );

    const entries: DecryptedPartsBankEntry[] = [
      {
        ...samplePayload(),
        name: "Light Source",
        label: "Light Source",
        partId: first.id,
        appearanceCount: 0,
        mapIds: [],
        status: "ACTIVE",
        fadedAt: null,
        updatedAt: new Date().toISOString(),
      },
      {
        ...samplePayload(),
        name: "Full Source",
        label: "Full Source",
        partType: "exile",
        partId: second.id,
        appearanceCount: 0,
        mapIds: [],
        status: "ACTIVE",
        fadedAt: null,
        updatedAt: new Date().toISOString(),
      },
    ];

    const lightSnapshot = buildWorkspaceSnapshotFromBankParts(entries, "light");
    const fullSnapshot = buildWorkspaceSnapshotFromBankParts(entries, "full");
    expect(lightSnapshot.nodes).toHaveLength(2);
    expect(lightSnapshot.nodes[0]?.partId).toBe(first.id);
    expect(lightSnapshot.nodes[1]?.partId).toBe(second.id);
    const firstPos = lightSnapshot.nodes[0]?.position as { x: number; y: number };
    const secondPos = lightSnapshot.nodes[1]?.position as { x: number; y: number };
    expect(secondPos.x).toBeGreaterThan(firstPos.x);
    expect(secondPos.y).toBe(firstPos.y);
    expect(lightSnapshot.nodes[0]?.data?.scratchpad).toBe("");
    expect(fullSnapshot.nodes[0]?.data?.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(JSON.stringify(lightSnapshot.nodes[0]?.data)).not.toContain(
      SENTINEL_IMPRESSION
    );
    expect(JSON.stringify(fullSnapshot.nodes[0]?.data)).toContain(
      SENTINEL_IMPRESSION
    );
    expect(lightSnapshot.nodes[0]?.style).toMatchObject({
      textAlign: "right",
      borderRadius: 25,
    });

    const masterKey = await generateMasterKey(true);
    const mapDek = await generateMapDek(true);
    const wrappedMapKey = await wrapMapDek(mapDek, masterKey);
    const encryptedLight = await encryptCanvasSnapshot(
      lightSnapshot,
      mapDek,
      wrappedMapKey
    );
    expect(encryptedLight.nodes.map((node) => node.bankPartId).sort()).toEqual(
      [first.id, second.id].sort()
    );
    const created = await createEncryptedMap(db, ownerId, encryptedLight);
    await persistEncryptedCanvas(db, ownerId, created.id, encryptedLight);
    const nodes = await db.node.findMany({ where: { mapId: created.id } });
    expect(nodes.map((node) => node.bankPartId).sort()).toEqual(
      [first.id, second.id].sort()
    );
  });

  it("places several parts on a grid and keeps light vs full history for each", () => {
    const entries: DecryptedPartsBankEntry[] = ["a", "b", "c"].map(
      (partId, index) => ({
        ...samplePayload(),
        name: `Part ${index + 1}`,
        label: `Part ${index + 1}`,
        partId,
        appearanceCount: 0,
        mapIds: [],
        status: "ACTIVE",
        fadedAt: null,
        updatedAt: "2026-12-22T00:00:00.000Z",
      })
    );

    const lightSnapshot = buildWorkspaceSnapshotFromBankParts(entries, "light");
    const fullSnapshot = buildWorkspaceSnapshotFromBankParts(entries, "full");
    expect(lightSnapshot.nodes).toHaveLength(3);
    expect(fullSnapshot.nodes).toHaveLength(3);

    const positions = fullSnapshot.nodes.map(
      (node) => node.position as { x: number; y: number }
    );
    expect(positions[0]).toEqual({ x: 80, y: 80 });
    expect(positions[1]?.x).toBeGreaterThan(positions[0]!.x);
    expect(positions[1]?.y).toBe(positions[0]?.y);
    expect(positions[2]?.x).toBe(positions[0]?.x);
    expect(positions[2]?.y).toBeGreaterThan(positions[0]!.y);
    const unique = new Set(positions.map((pos) => `${pos.x},${pos.y}`));
    expect(unique.size).toBe(3);

    for (const node of lightSnapshot.nodes) {
      expect(node.data?.scratchpad).toBe("");
      expect(node.data?.needs).toEqual([]);
      expect(JSON.stringify(node.data)).not.toContain(SENTINEL_IMPRESSION);
      expect(node.data?.name).toMatch(/^Part /);
    }
    for (const node of fullSnapshot.nodes) {
      expect(node.data?.scratchpad).toBe(SENTINEL_SCRATCHPAD);
      expect(node.data?.needs).toEqual([SENTINEL_NEED]);
      expect(JSON.stringify(node.data)).toContain(SENTINEL_IMPRESSION);
    }

    expect(workspaceHistoryChoice("full").label).toBe("Bring their history");
    expect(workspaceHistoryChoice("light").label).toBe("Start fresh");
    expect(workspaceHistoryChoice("full").helper.toLowerCase()).not.toContain(
      "journal"
    );
    expect(workspaceHistoryChoice("light").helper.toLowerCase()).not.toContain(
      "journal"
    );
    expect(workspaceHistoryChoice("full").label).not.toMatch(/full import/i);
    expect(workspaceHistoryChoice("light").label).not.toMatch(/light import/i);
  });

  it("does not let a fresh-start workspace copy wipe saved bank history", () => {
    const existing = samplePayload();
    const light = lightImportPart(existing, "bank-part-1");
    const merged = mergeBankPayload(
      {
        v: 1,
        name: light.name,
        label: light.label,
        image: light.image,
        partType: light.partType,
        scratchpad: light.scratchpad,
        needs: light.needs,
        fears: light.fears,
        insights: light.insights,
        Emotions: light.Emotions,
        Thoughts: light.Thoughts,
        Sensations: light.Sensations,
        Behaviors: light.Behaviors,
        Others: light.Others,
        customImpressionBuckets: light.customImpressionBuckets,
      },
      existing
    );
    expect(merged.scratchpad).toBe(SENTINEL_SCRATCHPAD);
    expect(merged.needs).toEqual([SENTINEL_NEED]);
    expect(merged.fears).toEqual([SENTINEL_FEAR]);
    expect(JSON.stringify(merged.Emotions)).toContain(SENTINEL_IMPRESSION);
  });
});

describe("Parts Bank transformations", () => {
  it("records a Shift / Rename in encrypted history", async () => {
    const { dek } = await ownerBankDek();
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(samplePayload(), dek)
    );
    const shifted = shiftPartPayload(samplePayload(), {
      name: "Gentle Guide",
      partType: "custom",
      customPartType: "ally",
      note: SENTINEL_NOTE,
    });
    expect(shifted.history?.[0]?.summary).toContain("Shifted role from");
    expect(shifted.history?.[0]?.note).toBe(SENTINEL_NOTE);

    await updateEncryptedBankPart(
      db,
      ownerId,
      created.id,
      await encryptPayload(shifted, dek)
    );
    const stored = await getEncryptedBankPart(db, ownerId, created.id);
    const decrypted = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: stored.ciphertext!,
        iv: stored.iv!,
        keyVersion: stored.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.name).toBe("Gentle Guide");
    expect(decrypted.history?.[0]?.note).toBe(SENTINEL_NOTE);

    const rows = await db.part.findMany({ where: { userId: ownerId } });
    const persisted = JSON.stringify(rows);
    expect(persisted).not.toContain(SENTINEL_NOTE);
    expect(persisted).not.toContain("Gentle Guide");
    expect(persisted).not.toContain("Shifted role from");
  });

  it("merges two parts into one active entry and leaves old map nodes intact", async () => {
    const { dek } = await ownerBankDek();
    const left = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        { ...samplePayload(), name: "Inner Critic", label: "Inner Critic" },
        dek
      )
    );
    const right = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        {
          ...samplePayload(),
          name: "Busy Protector",
          label: "Busy Protector",
          needs: ["rest", SENTINEL_NEED],
        },
        dek
      )
    );
    const map = await persistMapWithBankPart("Merge map", "critic-node", left.id, {
      name: "Inner Critic",
      label: "Inner Critic",
    });

    const unified = mergePartPayloads(
      [
        { ...samplePayload(), name: "Inner Critic", label: "Inner Critic" },
        {
          ...samplePayload(),
          name: "Busy Protector",
          label: "Busy Protector",
          needs: ["rest", SENTINEL_NEED],
        },
      ],
      { name: "Steady Ally", partType: "custom", customPartType: "ally", note: SENTINEL_NOTE }
    );
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(unified, dek)
    );
    await updateEncryptedBankPart(db, ownerId, left.id, {
      ...(await encryptPayload(samplePayload(), dek)),
      status: "MERGED",
    });
    await updateEncryptedBankPart(db, ownerId, right.id, {
      ...(await encryptPayload(samplePayload(), dek)),
      status: "MERGED",
    });

    const listed = await listEncryptedBank(db, ownerId);
    const active = listed.parts.filter((part) => part.status === "ACTIVE");
    expect(active.map((part) => part.id)).toEqual([created.id]);
    expect(listed.parts.filter((part) => part.status === "MERGED")).toHaveLength(2);

    const node = await db.node.findFirst({ where: { mapId: map.id } });
    expect(node?.bankPartId).toBe(left.id);
    expect(node?.ciphertext).toBeTruthy();
    expect(unified.needs).toEqual(expect.arrayContaining(["rest", SENTINEL_NEED]));
    expect(unified.history?.[0]?.summary).toContain("Merged from");
  });

  it("splits one part into two active entries and leaves old map nodes intact", async () => {
    const { dek } = await ownerBankDek();
    const original = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        { ...samplePayload(), name: "Young Exile", label: "Young Exile" },
        dek
      )
    );
    const map = await persistMapWithBankPart(
      "Split map",
      "exile-node",
      original.id,
      { name: "Young Exile", label: "Young Exile" }
    );
    const split = splitPartPayloads(
      { ...samplePayload(), name: "Young Exile", label: "Young Exile" },
      [
        { name: "Tender Exile", partType: "exile" },
        { name: "Brave Exile", partType: "exile" },
      ],
      SENTINEL_NOTE
    );
    const first = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(split.created[0]!, dek)
    );
    const second = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(split.created[1]!, dek)
    );
    await updateEncryptedBankPart(db, ownerId, original.id, {
      ...(await encryptPayload(split.source, dek)),
      status: "SPLIT",
    });

    const listed = await listEncryptedBank(db, ownerId);
    expect(
      listed.parts.filter((part) => part.status === "ACTIVE").map((part) => part.id).sort()
    ).toEqual([first.id, second.id].sort());
    expect(listed.parts.find((part) => part.id === original.id)?.status).toBe("SPLIT");

    const node = await db.node.findFirst({ where: { mapId: map.id } });
    expect(node?.bankPartId).toBe(original.id);
    expect(split.created[0]?.history?.[0]?.summary).toContain("Split from");
  });

  it("archives a part, restores it, then permanently deletes the bank row", async () => {
    const { dek } = await ownerBankDek();
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        {
          ...samplePayload(),
          history: [
            {
              at: "2026-12-22T00:00:00.000Z",
              kind: "shift",
              summary: SENTINEL_HISTORY,
              note: SENTINEL_NOTE,
            },
          ],
        },
        dek
      )
    );
    const map = await persistMapWithBankPart(
      "Fade map",
      "fade-node",
      created.id,
      { name: SENTINEL_NAME, label: SENTINEL_NAME }
    );

    const faded = fadePartPayload(samplePayload(), SENTINEL_NOTE);
    await updateEncryptedBankPart(db, ownerId, created.id, {
      ...(await encryptPayload(faded, dek)),
      status: "FADED",
      fadedAt: new Date().toISOString(),
    });
    let listed = await listEncryptedBank(db, ownerId);
    expect(listed.parts.find((part) => part.id === created.id)?.status).toBe("FADED");
    expect(listed.parts.filter((part) => part.status === "ACTIVE")).toHaveLength(0);

    const restored = restorePartPayload(faded);
    await updateEncryptedBankPart(db, ownerId, created.id, {
      ...(await encryptPayload(restored, dek)),
      status: "ACTIVE",
      fadedAt: null,
    });
    listed = await listEncryptedBank(db, ownerId);
    expect(listed.parts.find((part) => part.id === created.id)?.status).toBe("ACTIVE");

    await deleteEncryptedBankPart(db, ownerId, created.id);
    const gone = await db.part.findUnique({ where: { id: created.id } });
    expect(gone).toBeNull();
    const node = await db.node.findFirst({ where: { mapId: map.id } });
    expect(node).toBeTruthy();
    expect(node?.bankPartId).toBeNull();
    expect(node?.ciphertext).toBeTruthy();

    const rows = await db.part.findMany({ where: { userId: ownerId } });
    const persisted = JSON.stringify(rows);
    expect(persisted).not.toContain(SENTINEL_NOTE);
    expect(persisted).not.toContain(SENTINEL_HISTORY);
    expect(faded.history?.at(-1)?.summary).toBe("Archived");
  });
});

describe("Pinned parts and Focus Session", () => {
  it("stores pin, moodTheme, and imageUrl only inside the encrypted payload", async () => {
    const { dek } = await ownerBankDek();
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(samplePayload(), dek)
    );
    const pinned = {
      ...toPartsBankPayload(samplePayload()),
      pinned: true,
      moodTheme: "meadow",
      imageUrl: "https://example.com/sunny.png",
    };
    await updateEncryptedBankPart(
      db,
      ownerId,
      created.id,
      await encryptPayload(pinned, dek)
    );

    const stored = await getEncryptedBankPart(db, ownerId, created.id);
    const decrypted = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: stored.ciphertext!,
        iv: stored.iv!,
        keyVersion: stored.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.pinned).toBe(true);
    expect(decrypted.moodTheme).toBe("meadow");
    expect(decrypted.imageUrl).toBe("https://example.com/sunny.png");

    const unpinned = { ...pinned, pinned: false };
    await updateEncryptedBankPart(
      db,
      ownerId,
      created.id,
      await encryptPayload(unpinned, dek)
    );
    const after = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: (await getEncryptedBankPart(db, ownerId, created.id)).ciphertext!,
        iv: (await getEncryptedBankPart(db, ownerId, created.id)).iv!,
        keyVersion: 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(after.pinned).toBe(false);

    const rows = await db.part.findMany({ where: { userId: ownerId } });
    const persisted = JSON.stringify(rows);
    expect(persisted).not.toContain("meadow");
    expect(persisted).not.toContain("https://example.com/sunny.png");
    expect(() =>
      assertEncryptedBankWrite({
        ciphertext: "abc",
        iv: "def",
        pinned: true,
      })
    ).toThrow(/ciphertext/i);
  });

  it("lets a Focus Session edit the canonical bank part without creating a map", async () => {
    const { dek } = await ownerBankDek();
    const created = await createEncryptedBankPart(
      db,
      ownerId,
      await encryptPayload(
        {
          ...samplePayload(),
          pinned: true,
          moodTheme: "honey",
        },
        dek
      )
    );
    const mapsBefore = await db.map.count({ where: { userId: ownerId } });
    const focused = {
      ...toPartsBankPayload({
        ...samplePayload(),
        pinned: true,
        moodTheme: "honey",
      }),
      scratchpad: "Focus session scratchpad",
      needs: ["safety", SENTINEL_NEED],
      fears: [SENTINEL_FEAR],
      insights: ["I can pause"],
      Emotions: [
        {
          id: "focus-imp-1",
          type: "emotion",
          data: { label: SENTINEL_IMPRESSION },
        },
      ],
    };
    await updateEncryptedBankPart(
      db,
      ownerId,
      created.id,
      await encryptPayload(focused, dek)
    );

    const stored = await getEncryptedBankPart(db, ownerId, created.id);
    const decrypted = await decryptPayload<PartsBankPayload>(
      {
        ciphertext: stored.ciphertext!,
        iv: stored.iv!,
        keyVersion: stored.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.scratchpad).toBe("Focus session scratchpad");
    expect(decrypted.needs).toEqual(["safety", SENTINEL_NEED]);
    expect(decrypted.pinned).toBe(true);
    expect(decrypted.moodTheme).toBe("honey");
    expect(await db.map.count({ where: { userId: ownerId } })).toBe(mapsBefore);

    const rows = await db.part.findMany({ where: { userId: ownerId } });
    const persisted = JSON.stringify(rows);
    expect(persisted).not.toContain("Focus session scratchpad");
    expect(persisted).not.toContain(SENTINEL_IMPRESSION);
    expect(persisted).not.toContain("honey");
  });
});
