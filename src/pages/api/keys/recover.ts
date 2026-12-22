import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  KeyServiceError,
  recoverWithRecoveryKey,
} from "@/lib/crypto/keyService";

type RecoverBody = {
  recoveryKey?: string;
  wrappedMasterKey?: string;
  recoveryKeyHash?: string;
};

/**
 * POST /api/keys/recover — reset vault passphrase using the Recovery Key.
 * Client unwraps UMK with recovery key, re-wraps with new passphrase, then posts.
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

  const body = (req.body ?? {}) as RecoverBody;
  if (!body.recoveryKey || !body.wrappedMasterKey) {
    return res.status(400).json({
      error: "recoveryKey and wrappedMasterKey are required",
    });
  }

  try {
    const bundle = await recoverWithRecoveryKey(prisma, session.user.id, {
      recoveryKey: body.recoveryKey,
      wrappedMasterKey: body.wrappedMasterKey,
      recoveryKeyHash: body.recoveryKeyHash,
    });
    return res.status(200).json(bundle);
  } catch (error) {
    if (error instanceof KeyServiceError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Failed to recover vault passphrase");
    return res.status(500).json({ error: "Failed to recover vault passphrase" });
  }
}
