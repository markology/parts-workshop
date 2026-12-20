import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DalAuthorizationError, DalNotFoundError } from "./errors";
import * as userKeys from "./userKeys";
import * as parts from "./parts";
import * as maps from "./maps";
import * as nodes from "./nodes";
import * as edges from "./edges";
import * as journals from "./journals";
import * as sessions from "./sessions";
import * as assets from "./assets";
import * as mapShares from "./mapShares";

const db = new PrismaClient();

const OWNER_EMAIL = "dal-owner@test.parts";
const OTHER_EMAIL = "dal-other@test.parts";
const VIEWER_EMAIL = "dal-viewer@test.parts";
const EDITOR_EMAIL = "dal-editor@test.parts";

let ownerId: string;
let otherId: string;
let viewerId: string;
let editorId: string;

async function wipeTestUsers() {
  const emails = [OWNER_EMAIL, OTHER_EMAIL, VIEWER_EMAIL, EDITOR_EMAIL];
  const users = await db.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return;

  await db.mapShare.deleteMany({
    where: {
      OR: [
        { ownerUserId: { in: ids } },
        { sharedWithUserId: { in: ids } },
      ],
    },
  });
  await db.asset.deleteMany({ where: { userId: { in: ids } } });
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.edge.deleteMany({ where: { userId: { in: ids } } });
  await db.node.deleteMany({ where: { userId: { in: ids } } });
  await db.journalEntry.deleteMany({ where: { userId: { in: ids } } });
  await db.part.deleteMany({ where: { userId: { in: ids } } });
  await db.map.deleteMany({ where: { userId: { in: ids } } });
  await db.userKey.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  await wipeTestUsers();
  const [owner, other, viewer, editor] = await Promise.all([
    db.user.create({ data: { email: OWNER_EMAIL, name: "Owner" } }),
    db.user.create({ data: { email: OTHER_EMAIL, name: "Other" } }),
    db.user.create({ data: { email: VIEWER_EMAIL, name: "Viewer" } }),
    db.user.create({ data: { email: EDITOR_EMAIL, name: "Editor" } }),
  ]);
  ownerId = owner.id;
  otherId = other.id;
  viewerId = viewer.id;
  editorId = editor.id;
});

beforeEach(async () => {
  await db.mapShare.deleteMany({
    where: {
      OR: [
        { ownerUserId: { in: [ownerId, otherId, viewerId, editorId] } },
        { sharedWithUserId: { in: [ownerId, otherId, viewerId, editorId] } },
      ],
    },
  });
  await db.asset.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.session.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.edge.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.node.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.journalEntry.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.part.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.map.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
  await db.userKey.deleteMany({
    where: { userId: { in: [ownerId, otherId, viewerId, editorId] } },
  });
});

afterAll(async () => {
  await wipeTestUsers();
  await db.$disconnect();
});

describe("DAL userKeys", () => {
  it("allows owner CRUD and rejects cross-user access", async () => {
    const created = await userKeys.upsertUserKey(db, ownerId, ownerId, {
      wrappedMasterKey: "wrap-1",
      keyVersion: 1,
    });
    expect(created.wrappedMasterKey).toBe("wrap-1");

    const fetched = await userKeys.getUserKey(db, ownerId, ownerId);
    expect(fetched?.id).toBe(created.id);

    const updated = await userKeys.updateUserKey(db, ownerId, ownerId, {
      wrappedMasterKey: "wrap-2",
    });
    expect(updated.wrappedMasterKey).toBe("wrap-2");

    await expect(
      userKeys.getUserKey(db, otherId, ownerId)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      userKeys.updateUserKey(db, otherId, ownerId, {
        wrappedMasterKey: "stolen",
      })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      userKeys.deleteUserKey(db, otherId, ownerId)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await userKeys.deleteUserKey(db, ownerId, ownerId);
    await expect(
      userKeys.updateUserKey(db, ownerId, ownerId, { keyVersion: 2 })
    ).rejects.toBeInstanceOf(DalNotFoundError);
  });
});

describe("DAL parts", () => {
  it("allows owner CRUD and rejects cross-user read/update/delete", async () => {
    const part = await parts.createPart(db, ownerId, ownerId, {
      title: "Inner Critic",
      name: "Critic",
      partType: "manager",
    });

    const listed = await parts.listParts(db, ownerId, ownerId);
    expect(listed.map((p) => p.id)).toContain(part.id);

    await expect(
      parts.getPart(db, otherId, part.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      parts.updatePart(db, otherId, part.id, { name: "Hacked" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      parts.deletePart(db, otherId, part.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const updated = await parts.updatePart(db, ownerId, part.id, {
      name: "Softer Critic",
    });
    expect(updated.name).toBe("Softer Critic");

    await parts.deletePart(db, ownerId, part.id);
    await expect(parts.getPart(db, ownerId, part.id)).rejects.toBeInstanceOf(
      DalNotFoundError
    );
  });
});

describe("DAL maps + MapShare access", () => {
  async function createOwnerMap() {
    return maps.createMap(db, ownerId, ownerId, {
      title: "Shared Map",
      nodes: [],
      edges: [],
      sidebarImpressions: [],
    });
  }

  it("allows owner CRUD and rejects cross-user access without a share", async () => {
    const map = await createOwnerMap();

    const got = await maps.getMap(db, ownerId, map.id);
    expect(got.title).toBe("Shared Map");

    await expect(maps.getMap(db, otherId, map.id)).rejects.toBeInstanceOf(
      DalAuthorizationError
    );
    await expect(
      maps.updateMap(db, otherId, map.id, { title: "Nope" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);
    await expect(maps.deleteMap(db, otherId, map.id)).rejects.toBeInstanceOf(
      DalAuthorizationError
    );

    await maps.deleteMap(db, ownerId, map.id);
  });

  it("enforces VIEWER read / EDITOR write / revoked denial", async () => {
    const map = await createOwnerMap();

    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: viewerId,
      role: "VIEWER",
      wrappedMapKey: "viewer-key",
    });
    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: editorId,
      role: "EDITOR",
      wrappedMapKey: "editor-key",
    });

    // Viewer can read
    const viewed = await maps.getMap(db, viewerId, map.id);
    expect(viewed.id).toBe(map.id);

    // Viewer cannot write
    await expect(
      maps.updateMap(db, viewerId, map.id, { title: "Viewer edit" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    // Editor can write
    const edited = await maps.updateMap(db, editorId, map.id, {
      title: "Editor edit",
    });
    expect(edited.title).toBe("Editor edit");

    // Editor still cannot delete (owner-only)
    await expect(maps.deleteMap(db, editorId, map.id)).rejects.toBeInstanceOf(
      DalAuthorizationError
    );

    // Revoke viewer share → read denied
    const shares = await mapShares.listSharesForMap(db, ownerId, map.id);
    const viewerShare = shares.find((s) => s.sharedWithUserId === viewerId);
    expect(viewerShare).toBeTruthy();
    await mapShares.revokeMapShare(db, ownerId, viewerShare!.id);

    await expect(maps.getMap(db, viewerId, map.id)).rejects.toBeInstanceOf(
      DalAuthorizationError
    );

    // Editor still works until revoked
    await maps.getMap(db, editorId, map.id);
  });
});

describe("DAL nodes/edges under MapShare", () => {
  it("lets editor mutate graph; viewer read-only; stranger denied", async () => {
    const map = await maps.createMap(db, ownerId, ownerId, {
      title: "Graph Map",
      nodes: [],
      edges: [],
      sidebarImpressions: [],
    });

    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: viewerId,
      role: "VIEWER",
      wrappedMapKey: "vk",
    });
    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: editorId,
      role: "EDITOR",
      wrappedMapKey: "ek",
    });

    const source = await nodes.createNode(db, editorId, map.id, {
      kind: "PART",
      ciphertext: "c1",
      iv: "iv1",
    });
    const target = await nodes.createNode(db, ownerId, map.id, {
      kind: "IMPRESSION",
      ciphertext: "c2",
      iv: "iv2",
    });

    await expect(
      nodes.createNode(db, viewerId, map.id, {
        kind: "PART",
        ciphertext: "blocked",
        iv: "iv",
      })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      nodes.getNode(db, otherId, source.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const listed = await nodes.listNodesForMap(db, viewerId, map.id);
    expect(listed).toHaveLength(2);

    const edge = await edges.createEdge(db, editorId, map.id, {
      sourceNodeId: source.id,
      targetNodeId: target.id,
      sourceHandle: "out",
      targetHandle: "in",
    });

    await expect(
      edges.deleteEdge(db, viewerId, edge.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await edges.deleteEdge(db, editorId, edge.id);
    await nodes.deleteNode(db, editorId, source.id);
  });
});

describe("DAL journals/sessions/assets MapShare rules", () => {
  it("scopes map-linked resources through share roles", async () => {
    const map = await maps.createMap(db, ownerId, ownerId, {
      title: "Journal Map",
      nodes: [],
      edges: [],
      sidebarImpressions: [],
    });

    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: viewerId,
      role: "VIEWER",
      wrappedMapKey: "vk",
    });
    await mapShares.createMapShare(db, ownerId, map.id, {
      sharedWithUserId: editorId,
      role: "EDITOR",
      wrappedMapKey: "ek",
    });

    const entry = await journals.createJournalEntry(db, editorId, editorId, {
      mapId: map.id,
      title: "Shared note",
      contentText: "hello",
      ciphertext: "jc",
      iv: "jiv",
    });
    expect(entry.userId).toBe(ownerId);

    await expect(
      journals.createJournalEntry(db, viewerId, viewerId, {
        mapId: map.id,
        title: "viewer write",
      })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const read = await journals.getJournalEntry(db, viewerId, entry.id);
    expect(read.title).toBe("Shared note");

    await expect(
      journals.updateJournalEntry(db, viewerId, entry.id, { title: "nope" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const session = await sessions.createSession(db, editorId, editorId, {
      mapId: map.id,
      kind: "ifs",
      status: "active",
      ciphertext: "sc",
      iv: "siv",
    });
    await sessions.getSession(db, viewerId, session.id);
    await expect(
      sessions.updateSession(db, viewerId, session.id, { status: "done" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const asset = await assets.createAsset(db, editorId, editorId, {
      mapId: map.id,
      kind: "PART_ART",
      storageKey: "s3://art/1",
      mimeType: "image/png",
      wrappedFileKey: "wfk",
      iv: "aiv",
    });
    await assets.getAsset(db, viewerId, asset.id);
    await expect(
      assets.deleteAsset(db, viewerId, asset.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    // Revoke editor → write denied
    const shares = await mapShares.listSharesForMap(db, ownerId, map.id);
    const editorShare = shares.find((s) => s.sharedWithUserId === editorId)!;
    await mapShares.revokeMapShare(db, ownerId, editorShare.id);

    await expect(
      journals.updateJournalEntry(db, editorId, entry.id, { title: "after" })
    ).rejects.toBeInstanceOf(DalAuthorizationError);
  });
});
