import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  getOrInitKeyBundle,
  KeyServiceError,
} from "@/lib/crypto/keyService";

/**
 * GET /api/keys — fetch or auto-initialize the user's key bundle.
 * STANDARD: returns masterKeyBase64 for in-memory client use (never logged).
 * ZERO_KNOWLEDGE: returns wrapped envelope only; client unwraps locally.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const bundle = await getOrInitKeyBundle(prisma, session.user.id);
    return res.status(200).json(bundle);
  } catch (error) {
    if (error instanceof KeyServiceError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Failed to load key bundle");
    return res.status(500).json({ error: "Failed to load key bundle" });
  }
}
