import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  createEncryptedBankPart,
  listEncryptedBank,
  PartsBankPayloadError,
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

  try {
    if (req.method === "GET") {
      const bank = await listEncryptedBank(prisma, session.user.id);
      return res.status(200).json(bank);
    }

    if (req.method === "POST") {
      const created = await createEncryptedBankPart(
        prisma,
        session.user.id,
        req.body
      );
      return res.status(201).json(created);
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
      return res.status(404).json({ error: "Not found" });
    }
    console.error("Parts Bank list/create failed");
    return res.status(500).json({ error: "Parts Bank request failed" });
  }
}
