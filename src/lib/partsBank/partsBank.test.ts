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
} from "./payload";
import {
  resolveCanonicalBankId,
  snapshotHasUnlinkedNamedParts,
  stampBankPartIdOnNode,
  zeroMapDuplicateBankIds,
} from "./canonical";
import { filterAndSortPartsBank } from "./sort";
import { fullImportPart, lightImportPart } from "./import";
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
      updatedAt: "2026-12-20T00:00:00.000Z",
    },
    {
      v: 1,
      name: "Alpha",
      partId: "a",
      appearanceCount: 3,
      mapIds: ["map-a", "map-b", "map-c"],
      updatedAt: "2026-12-21T00:00:00.000Z",
    },
    {
      v: 1,
      name: "beta",
      partId: "b",
      appearanceCount: 3,
      mapIds: ["map-d", "map-e", "map-f"],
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
      updatedAt: "2026-12-22T00:00:00.000Z",
    };
    const orphan: DecryptedPartsBankEntry = {
      ...samplePayload(),
      partId: "drop-me",
      appearanceCount: 0,
      mapIds: [],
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
