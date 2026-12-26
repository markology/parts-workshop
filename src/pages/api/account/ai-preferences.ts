import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";
import {
  isAiEnabled,
  mergeAiEnabledPreference,
  resolveConfiguredProvider,
} from "@/lib/ai/preferences";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions);

  if (!session?.user?.id) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userId = session.user.id;

  if (req.method === "GET") {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { preferences: true },
      });
      if (!user) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      return res.status(200).json({
        aiEnabled: isAiEnabled(user.preferences),
        configuredProvider: resolveConfiguredProvider(),
      });
    } catch {
      return res.status(500).json({ error: "Unable to load AI preferences" });
    }
  }

  if (req.method === "PATCH") {
    const aiEnabled = (req.body as { aiEnabled?: unknown } | undefined)
      ?.aiEnabled;
    if (typeof aiEnabled !== "boolean") {
      return res.status(400).json({ error: "aiEnabled must be a boolean" });
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { preferences: true },
      });
      if (!user) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const nextPreferences = mergeAiEnabledPreference(
        user.preferences,
        aiEnabled
      );

      await prisma.user.update({
        where: { id: userId },
        data: {
          preferences: nextPreferences as Prisma.InputJsonValue,
        },
      });

      return res.status(200).json({ aiEnabled });
    } catch {
      return res.status(500).json({ error: "Unable to update AI preferences" });
    }
  }

  return res.status(405).end();
}
