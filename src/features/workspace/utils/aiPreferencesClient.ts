export type AiPreferences = {
  aiEnabled: boolean;
  configuredProvider: "stub" | "openai" | "anthropic" | "xai";
};

export async function fetchAiPreferences(): Promise<AiPreferences> {
  const res = await fetch("/api/account/ai-preferences");
  if (!res.ok) {
    throw new Error("Unable to load AI preferences");
  }
  const data = (await res.json()) as Partial<AiPreferences>;
  return {
    aiEnabled: data.aiEnabled !== false,
    configuredProvider:
      data.configuredProvider === "openai" ||
      data.configuredProvider === "anthropic" ||
      data.configuredProvider === "xai"
        ? data.configuredProvider
        : "stub",
  };
}

export async function patchAiPreferences(
  aiEnabled: boolean
): Promise<{ aiEnabled: boolean }> {
  const res = await fetch("/api/account/ai-preferences", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aiEnabled }),
  });
  if (!res.ok) {
    throw new Error("Unable to update AI preferences");
  }
  const data = (await res.json()) as { aiEnabled?: boolean };
  return { aiEnabled: data.aiEnabled === true };
}

export async function requestTensionSessionTurn(input: {
  optionId: string;
  tensionTitle?: string;
  parts?: Array<{
    label: string;
    tensionDescription?: string;
    role?: string;
    notes?: string;
  }>;
  messages: Array<{ role: "guide" | "user"; text: string }>;
}): Promise<{ reply: string; provider: string; model: string }> {
  const res = await fetch("/api/ai/tension-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => null)) as
    | { reply?: string; provider?: string; model?: string; error?: string; code?: string }
    | null;
  if (!res.ok || !data?.reply) {
    const error = new Error(
      data?.code === "AI_OPT_IN_REQUIRED"
        ? "AI features require opt-in"
        : "Unable to complete this turn"
    ) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code = data?.code;
    throw error;
  }
  return {
    reply: data.reply,
    provider: data.provider ?? "stub",
    model: data.model ?? "stub",
  };
}
