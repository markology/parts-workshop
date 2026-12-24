import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import {
  convertLegacyJournal,
  deleteEncryptedJournal,
  getEncryptedJournal,
  JournalPayloadError,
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
  const rawId = req.query.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) return res.status(400).json({ error: "Missing journal id" });

  try {
    if (req.method === "GET") {
      const entry = await getEncryptedJournal(prisma, userId, id);
      return res.json(entry);
    }

    if (req.method === "PUT") {
      const convertLegacy = Boolean(req.body?.convertLegacy);
      const entry = convertLegacy
        ? await convertLegacyJournal(prisma, userId, id, req.body)
        : await updateEncryptedJournal(prisma, userId, id, req.body);
      return res.json(entry);
    }

    if (req.method === "DELETE") {
      await deleteEncryptedJournal(prisma, userId, id);
      return res.status(204).end();
    }

    return res.status(405).end();
  } catch (error) {
    if (error instanceof JournalPayloadError) {
      return res.status(400).json({ error: error.message });
    }
    if (error instanceof DalAuthorizationError) {
      return res.status(404).end();
    }
    if (error instanceof DalNotFoundError) {
      return res.status(404).end();
    }
    return res.status(500).json({ error: "Journal request failed" });
  }
}
