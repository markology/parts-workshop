import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import { isAiEnabled } from "@/lib/ai/preferences";

export type AiAccess = {
  userId: string;
  email: string;
};

/**
 * Pages API guard for AI routes.
 * Writes 401/403 and returns null when access is denied.
 */
export async function requireAiAccess(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<AiAccess | null> {
  const session = await getServerSession(req, res, authOptions);

  if (!session?.user?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { preferences: true, email: true },
  });

  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }

  if (!isAiEnabled(user.preferences)) {
    res.status(403).json({
      error: "AI features require opt-in",
      code: "AI_OPT_IN_REQUIRED",
    });
    return null;
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? user.email ?? "",
  };
}
