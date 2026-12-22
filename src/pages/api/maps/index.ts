import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import {
  CanvasPayloadValidationError,
  createEncryptedMap,
  listEncryptedMaps,
} from "@/lib/canvasAdapter/server";
import type { EncryptedCanvasWrite } from "@/lib/canvasAdapter/types";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";

function isEncryptedWrite(body: unknown): body is EncryptedCanvasWrite {
  if (!body || typeof body !== "object") return false;
  const value = body as EncryptedCanvasWrite;
  return (
    typeof value.wrappedMapKey === "string" &&
    !!value.map &&
    typeof value.map.ciphertext === "string" &&
    typeof value.map.iv === "string"
  );
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions);

  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userId = session.user.id;

  if (req.method === "GET") {
    try {
      const maps = await listEncryptedMaps(prisma, userId);
      return res.status(200).json(maps);
    } catch {
      return res.status(500).json({ error: "Failed to fetch maps" });
    }
  }

  if (req.method === "POST") {
    try {
      if (!isEncryptedWrite(req.body)) {
        return res.status(400).json({
          error: "Encrypted canvas payload required",
        });
      }

      const created = await createEncryptedMap(prisma, userId, req.body);
      return res.status(201).json(created);
    } catch (error) {
      if (error instanceof DalAuthorizationError) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (error instanceof DalNotFoundError) {
        return res.status(404).json({ error: "Not found" });
      }
      if (error instanceof CanvasPayloadValidationError) {
        return res.status(400).json({ error: error.message });
      }
      return res.status(500).json({ error: "Failed to create map" });
    }
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).end(`Method ${req.method} Not Allowed`);
}
