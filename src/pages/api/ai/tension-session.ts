import type { NextApiRequest, NextApiResponse } from "next";
import { requireAiAccess } from "@/lib/ai/authGuard";
import { completeTensionSessionTurn } from "@/lib/ai/provider";
import { parseTensionSessionPayload } from "@/lib/ai/tensionSessionPayload";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") return res.status(405).end();

  const access = await requireAiAccess(req, res);
  if (!access) return;

  const parsed = parseTensionSessionPayload(req.body);
  if (!parsed.ok) {
    return res.status(400).json({ error: parsed.error });
  }

  try {
    const result = await completeTensionSessionTurn(parsed.input);
    return res.status(200).json({
      reply: result.reply,
      provider: result.provider,
      model: result.model,
    });
  } catch {
    return res.status(500).json({ error: "Unable to complete this turn" });
  }
}
