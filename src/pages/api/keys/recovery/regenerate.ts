import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  KeyServiceError,
  regenerateRecoveryKey,
} from "@/lib/crypto/keyService";

type RegenerateBody = {
  wrappedMasterKey?: string;
  recoveryKeyHash?: string;
};

/**
 * POST /api/keys/recovery/regenerate — mint a fresh Recovery Key while unlocked.
 * Client already holds the UMK; posts new recovery wrap + hash only.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const body = (req.body ?? {}) as RegenerateBody;
  if (!body.wrappedMasterKey || !body.recoveryKeyHash) {
    return res.status(400).json({
      error: "wrappedMasterKey and recoveryKeyHash are required",
    });
  }

  try {
    const bundle = await regenerateRecoveryKey(prisma, session.user.id, {
      wrappedMasterKey: body.wrappedMasterKey,
      recoveryKeyHash: body.recoveryKeyHash,
    });
    return res.status(200).json(bundle);
  } catch (error) {
    if (error instanceof KeyServiceError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Failed to regenerate recovery key");
    return res.status(500).json({ error: "Failed to regenerate recovery key" });
  }
}
