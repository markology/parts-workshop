import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  deleteEncryptedBankPart,
  getEncryptedBankPart,
  PartsBankPayloadError,
  updateEncryptedBankPart,
} from "@/lib/partsBank/server";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const rawId = req.query.partId;
  const partId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!partId) {
    return res.status(400).json({ error: "Missing part id" });
  }

  try {
    if (req.method === "GET") {
      const part = await getEncryptedBankPart(prisma, session.user.id, partId);
      return res.status(200).json(part);
    }

    if (req.method === "PUT" || req.method === "PATCH") {
      const updated = await updateEncryptedBankPart(
        prisma,
        session.user.id,
        partId,
        req.body
      );
      return res.status(200).json(updated);
    }

    if (req.method === "DELETE") {
      await deleteEncryptedBankPart(prisma, session.user.id, partId);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (error instanceof PartsBankPayloadError) {
      return res.status(400).json({ error: error.message });
    }
    if (error instanceof DalAuthorizationError) {
      return res.status(403).json({ error: "Forbidden" });
    }
    if (error instanceof DalNotFoundError) {
      return res.status(404).json({ error: "Parts Bank entry not found" });
    }
    console.error("Parts Bank entry request failed");
    return res.status(500).json({ error: "Parts Bank request failed" });
  }
}
