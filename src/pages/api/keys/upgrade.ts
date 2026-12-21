import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { compare } from "bcryptjs";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  KeyServiceError,
  upgradeToZeroKnowledge,
} from "@/lib/crypto/keyService";

type UpgradeBody = {
  wrappedMasterKey?: string;
  recoveryKeyHash?: string;
  /** Required when the account has a password. */
  currentPassword?: string;
};

/**
 * POST /api/keys/upgrade — Standard → Zero-Knowledge Vault.
 * Client wraps the master key with passphrase + recovery key first.
 * Server clears kmsWrappedMasterKey permanently (no row re-encryption).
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

  const body = (req.body ?? {}) as UpgradeBody;
  if (!body.wrappedMasterKey || !body.recoveryKeyHash) {
    return res.status(400).json({
      error: "wrappedMasterKey and recoveryKeyHash are required",
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { passwordHash: true },
    });

    if (user?.passwordHash) {
      if (!body.currentPassword) {
        return res.status(400).json({
          error: "currentPassword is required to enable Zero-Knowledge Vault",
        });
      }
      const valid = await compare(body.currentPassword, user.passwordHash);
      if (!valid) {
        return res.status(403).json({ error: "Incorrect password" });
      }
    }

    const bundle = await upgradeToZeroKnowledge(prisma, session.user.id, {
      wrappedMasterKey: body.wrappedMasterKey,
      recoveryKeyHash: body.recoveryKeyHash,
    });

    return res.status(200).json(bundle);
  } catch (error) {
    if (error instanceof KeyServiceError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Failed to upgrade vault tier");
    return res.status(500).json({ error: "Failed to upgrade vault tier" });
  }
}
