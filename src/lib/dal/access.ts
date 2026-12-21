import type { MapShareRole, PrismaClient } from "@prisma/client";
import { DalAuthorizationError, DalNotFoundError } from "./errors";

export type AccessMode = "read" | "write";

const ROLE_RANK: Record<MapShareRole, number> = {
  VIEWER: 1,
  EDITOR: 2,
};

function requiredRole(mode: AccessMode): MapShareRole {
  return mode === "write" ? "EDITOR" : "VIEWER";
}

/**
 * Owner always passes. Otherwise an active (non-revoked) MapShare for the
 * actor must meet the minimum role for the access mode.
 */
export async function assertMapAccess(
  db: PrismaClient,
  actorUserId: string,
  mapId: string,
  mode: AccessMode
): Promise<{ mapOwnerId: string }> {
  const map = await db.map.findUnique({
    where: { id: mapId },
    select: { id: true, userId: true },
  });

  if (!map) {
    throw new DalNotFoundError("Map not found");
  }

  if (map.userId === actorUserId) {
    return { mapOwnerId: map.userId };
  }

  const share = await db.mapShare.findFirst({
    where: {
      mapId,
      sharedWithUserId: actorUserId,
      revokedAt: null,
    },
    select: { role: true },
  });

  if (!share) {
    throw new DalAuthorizationError("No active share for this map");
  }

  const needed = requiredRole(mode);
  if (ROLE_RANK[share.role] < ROLE_RANK[needed]) {
    throw new DalAuthorizationError(
      `Share role ${share.role} cannot ${mode} this map`
    );
  }

  return { mapOwnerId: map.userId };
}

/** Strict owner-only check (UserKey, Parts Bank, personal journals without map). */
export function assertOwner(
  actorUserId: string,
  resourceUserId: string,
  message = "Not the resource owner"
): void {
  if (actorUserId !== resourceUserId) {
    throw new DalAuthorizationError(message);
  }
}
