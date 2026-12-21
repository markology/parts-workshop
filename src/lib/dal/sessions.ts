import type { PrismaClient, Session } from "@prisma/client";
import { assertMapAccess, assertOwner } from "./access";
import { DalNotFoundError } from "./errors";

export type SessionCreateInput = {
  kind: string;
  status: string;
  ciphertext: string;
  iv: string;
  mapId?: string | null;
  nodeId?: string | null;
  keyVersion?: number;
  schemaVersion?: number;
};

export type SessionUpdateInput = Partial<SessionCreateInput>;

async function assertSessionAccess(
  db: PrismaClient,
  actorUserId: string,
  session: Pick<Session, "userId" | "mapId">,
  mode: "read" | "write"
): Promise<void> {
  if (session.mapId) {
    await assertMapAccess(db, actorUserId, session.mapId, mode);
    return;
  }
  assertOwner(
    actorUserId,
    session.userId,
    "Cannot access another user's session"
  );
}

export async function listSessionsForUser(
  db: PrismaClient,
  actorUserId: string,
  userId: string
): Promise<Session[]> {
  assertOwner(actorUserId, userId, "Cannot list another user's sessions");
  return db.session.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getSession(
  db: PrismaClient,
  actorUserId: string,
  sessionId: string
): Promise<Session> {
  const session = await db.session.findUnique({ where: { id: sessionId } });
  if (!session) {
    throw new DalNotFoundError("Session not found");
  }
  await assertSessionAccess(db, actorUserId, session, "read");
  return session;
}

export async function createSession(
  db: PrismaClient,
  actorUserId: string,
  userId: string,
  data: SessionCreateInput
): Promise<Session> {
  if (data.mapId) {
    const { mapOwnerId } = await assertMapAccess(
      db,
      actorUserId,
      data.mapId,
      "write"
    );
    userId = mapOwnerId;
  } else {
    assertOwner(actorUserId, userId, "Cannot create a session for another user");
  }

  return db.session.create({
    data: {
      userId,
      kind: data.kind,
      status: data.status,
      ciphertext: data.ciphertext,
      iv: data.iv,
      mapId: data.mapId ?? null,
      nodeId: data.nodeId ?? null,
      keyVersion: data.keyVersion ?? 1,
      schemaVersion: data.schemaVersion ?? 1,
    },
  });
}

export async function updateSession(
  db: PrismaClient,
  actorUserId: string,
  sessionId: string,
  data: SessionUpdateInput
): Promise<Session> {
  const session = await db.session.findUnique({ where: { id: sessionId } });
  if (!session) {
    throw new DalNotFoundError("Session not found");
  }
  await assertSessionAccess(db, actorUserId, session, "write");
  return db.session.update({
    where: { id: sessionId },
    data,
  });
}

export async function deleteSession(
  db: PrismaClient,
  actorUserId: string,
  sessionId: string
): Promise<void> {
  const session = await db.session.findUnique({ where: { id: sessionId } });
  if (!session) {
    throw new DalNotFoundError("Session not found");
  }
  await assertSessionAccess(db, actorUserId, session, "write");
  await db.session.delete({ where: { id: sessionId } });
}
