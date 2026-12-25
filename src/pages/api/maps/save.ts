// pages/api/maps/save.ts
// Beacon/keepalive saves must already be encrypted by the Canvas Adapter.
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { NextApiRequest, NextApiResponse } from "next";
import {
  CanvasPayloadValidationError,
  persistEncryptedCanvas,
  StaleCanvasSaveError,
} from "@/lib/canvasAdapter/server";
import type { EncryptedCanvasWrite } from "@/lib/canvasAdapter/types";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";

export const config = {
  api: {
    bodyParser: false,
  },
};

function isEncryptedWrite(body: unknown): body is EncryptedCanvasWrite & {
  mapId: string;
} {
  if (!body || typeof body !== "object") return false;
  const value = body as EncryptedCanvasWrite & { mapId?: string };
  return (
    typeof value.mapId === "string" &&
    typeof value.wrappedMapKey === "string" &&
    !!value.map &&
    typeof value.map.ciphertext === "string" &&
    typeof value.map.iv === "string" &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.edges)
  );
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") return res.status(405).end();

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) return res.status(401).end();
  const userId = session.user.id;

  const chunks: Buffer[] = [];

  req.on("data", (chunk) => {
    chunks.push(chunk);
  });

  req.on("end", async () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

      if (!isEncryptedWrite(body)) {
        return res.status(400).json({
          error: "Encrypted canvas payload required",
        });
      }
      if (body.saveSeq === undefined || body.expectedSaveSeqs === undefined) {
        return res.status(400).json({
          error: "saveSeq and expectedSaveSeqs are required",
        });
      }

      await persistEncryptedCanvas(prisma, userId, body.mapId, body);
      res.status(200).json({ ok: true });
    } catch (err) {
      if (err instanceof DalAuthorizationError) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (err instanceof DalNotFoundError) {
        return res.status(404).json({ error: "Map not found" });
      }
      if (err instanceof CanvasPayloadValidationError) {
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof StaleCanvasSaveError) {
        return res.status(409).json({
          error: "Stale map save",
          currentSaveSeq: err.currentSaveSeq,
        });
      }
      console.error("Encrypted save error");
      res.status(500).json({ error: "Save failed" });
    }
  });
}
