import OpenAI from "openai";

/**
 * OpenAI client for AI features.
 * Returns null when OPENAI_API_KEY is unset so the rest of the app can boot locally.
 */
export function getOpenAI(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

/** @deprecated Prefer getOpenAI() — throws a clear error if the key is missing */
export const openai = new Proxy({} as OpenAI, {
  get(_target, prop, receiver) {
    const client = getOpenAI();
    if (!client) {
      throw new Error(
        "AI is unavailable: set OPENAI_API_KEY in .env to enable AI features."
      );
    }
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
