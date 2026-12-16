import type { NextApiResponse } from "next";
import { getOpenAI } from "@/ai";
import type OpenAI from "openai";

export const AI_UNAVAILABLE_MESSAGE =
  "AI is unavailable: set OPENAI_API_KEY in .env to enable AI features.";

/** Returns an OpenAI client, or writes a 503 and returns null. */
export function requireOpenAI(res: NextApiResponse): OpenAI | null {
  const client = getOpenAI();
  if (!client) {
    res.status(503).json({ error: AI_UNAVAILABLE_MESSAGE });
    return null;
  }
  return client;
}
