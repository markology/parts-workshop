import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import {
  CanvasPayloadValidationError,
  deleteEncryptedMap,
  loadEncryptedCanvas,
  persistEncryptedCanvas,
  StaleCanvasSaveError,
} from "@/lib/canvasAdapter/server";
import type { EncryptedCanvasWrite } from "@/lib/canvasAdapter/types";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import { listEncryptedJournals } from "@/lib/journal/server";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "20mb",
    },
  },
};

const streamToString = async (stream: ReadableStream<Uint8Array>) => {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    result += decoder.decode(value, { stream: true });
  }

  return result;
};

function isEncryptedWrite(body: unknown): body is EncryptedCanvasWrite {
  if (!body || typeof body !== "object") return false;
  const value = body as EncryptedCanvasWrite;
  return (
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
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userId = session.user.id;
  const rawId = req.query.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;

  if (!id || typeof id !== "string") {
    return res.status(400).json({ error: "Missing or invalid ID" });
  }

  if (req.method === "GET") {
    try {
      const encrypted = await loadEncryptedCanvas(prisma, userId, id);

      const journals = await listEncryptedJournals(prisma, userId, {
        nodeId: null,
      });

      return res.status(200).json({
        ...encrypted,
        journalEntries: journals.entries,
        wrappedJournalKey: journals.wrappedJournalKey,
      });
    } catch (error) {
      if (error instanceof DalAuthorizationError) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (error instanceof DalNotFoundError) {
        return res.status(404).json({ error: "Map not found" });
      }
      return res.status(500).json({ error: "Failed to fetch map" });
    }
  }

  if (req.method === "POST" || req.method === "PUT") {
    try {
      let body = req.body;

      if (body instanceof ReadableStream) {
        const raw = await streamToString(body);
        body = JSON.parse(raw);
      }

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

      const saved = await persistEncryptedCanvas(prisma, userId, id, body);

      return res.status(200).json({ success: true, id: saved.id });
    } catch (error) {
      if (error instanceof DalAuthorizationError) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (error instanceof DalNotFoundError) {
        return res.status(404).json({ error: "Map not found" });
      }
      if (error instanceof CanvasPayloadValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof StaleCanvasSaveError) {
        return res.status(409).json({
          error: "Stale map save",
          currentSaveSeq: error.currentSaveSeq,
        });
      }
      return res.status(500).json({ error: "Update failed" });
    }
  }

  if (req.method === "DELETE") {
    try {
      await deleteEncryptedMap(prisma, userId, id);
      return res.status(200).json({ success: true });
    } catch (error) {
      if (error instanceof DalAuthorizationError) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (error instanceof DalNotFoundError) {
        return res.status(404).json({ error: "Map not found" });
      }
      return res.status(500).json({ error: "Delete failed" });
    }
  }

  res.setHeader("Allow", ["GET", "POST", "PUT", "DELETE"]);
  return res.status(405).end(`Method ${req.method} Not Allowed`);
}
