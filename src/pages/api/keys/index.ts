import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  getOrInitKeyBundle,
  KeyServiceError,
  storeWrappedJournalKey,
  storeWrappedPartsBankKey,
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
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    if (req.method === "GET") {
      const bundle = await getOrInitKeyBundle(prisma, session.user.id);
      return res.status(200).json(bundle);
    }

    if (req.method === "PUT") {
      const wrappedPartsBankKey =
        typeof req.body?.wrappedPartsBankKey === "string"
          ? req.body.wrappedPartsBankKey
          : "";
      const wrappedJournalKey =
        typeof req.body?.wrappedJournalKey === "string"
          ? req.body.wrappedJournalKey
          : "";

      if (!wrappedPartsBankKey && !wrappedJournalKey) {
        return res.status(400).json({
          error: "wrappedPartsBankKey or wrappedJournalKey is required",
        });
      }

      let bundle = await getOrInitKeyBundle(prisma, session.user.id);
      if (wrappedPartsBankKey) {
        bundle = await storeWrappedPartsBankKey(
          prisma,
          session.user.id,
          wrappedPartsBankKey
        );
      }
      if (wrappedJournalKey) {
        bundle = await storeWrappedJournalKey(
          prisma,
          session.user.id,
          wrappedJournalKey
        );
      }
      return res.status(200).json(bundle);
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (error instanceof KeyServiceError) {
      return res.status(error.status).json({ error: error.message });
    }
    const message =
      error instanceof Error ? error.message : "Failed to load key bundle";
    console.error("Failed to load key bundle");
    // Surface config errors (e.g. missing KMS) in local/dev so the UI can retry meaningfully.
    const expose =
      process.env.NODE_ENV !== "production" ||
      message.includes("VAULT_KMS_KEY");
    return res.status(500).json({
      error: expose ? message : "Failed to load key bundle",
    });
  }
}
