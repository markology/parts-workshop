import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import {
  createEncryptedJournal,
  deleteEncryptedJournal,
  deleteEncryptedJournals,
  JournalPayloadError,
  listEncryptedJournals,
  updateEncryptedJournal,
} from "@/lib/journal/server";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) return res.status(401).end();

  const userId = session.user.id;
  const rawNodeId = req.query.nodeId;
  const nodeId = Array.isArray(rawNodeId) ? rawNodeId[0] : rawNodeId;

  if (!nodeId) return res.status(400).json({ error: "Missing nodeId" });

  try {
    if (req.method === "GET") {
      const includeHistory =
        req.query.history === "true" || req.query.history === "1";
      const list = await listEncryptedJournals(prisma, userId, { nodeId });

      if (includeHistory) {
        return res.json(list);
      }

      if (list.entries.length === 0) {
        return res.status(404).json({ error: "No journal entries found" });
      }

      return res.json({
        ...list.entries[0],
        wrappedJournalKey: list.wrappedJournalKey,
      });
    }

    if (req.method === "POST") {
      const { entryId, createNewVersion } = req.body ?? {};
      const shouldCreateNew = createNewVersion || !entryId;

      if (!shouldCreateNew) {
        const entry = await updateEncryptedJournal(
          prisma,
          userId,
          entryId,
          req.body,
          { nodeId }
        );
        return res.json(entry);
      }

      const entry = await createEncryptedJournal(prisma, userId, {
        ...(req.body ?? {}),
        nodeId,
      }, { nodeId });
      return res.json(entry);
    }

    if (req.method === "DELETE") {
      const entryId =
        (req.query.entryId as string | undefined) ?? req.body?.entryId;

      if (!entryId) {
        await deleteEncryptedJournals(prisma, userId, { nodeId });
        return res.status(204).end();
      }

      await deleteEncryptedJournal(prisma, userId, entryId, { nodeId });
      return res.status(204).end();
    }

    return res.status(405).end();
  } catch (error) {
    if (error instanceof JournalPayloadError) {
      return res.status(400).json({ error: error.message });
    }
    if (
      error instanceof DalAuthorizationError ||
      error instanceof DalNotFoundError
    ) {
      return res.status(404).json({ error: "Journal entry not found" });
    }
    return res.status(500).json({ error: "Journal request failed" });
  }
}
