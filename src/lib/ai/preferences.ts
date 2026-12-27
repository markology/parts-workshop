export type AiProviderName = "stub" | "openai" | "anthropic" | "xai";

export type UserPreferences = {
  aiEnabled?: boolean;
  [key: string]: unknown;
};

/** AI is on unless the user explicitly turned it off. */
export function isAiEnabled(preferences: unknown): boolean {
  return (
    (preferences as { aiEnabled?: boolean } | null)?.aiEnabled !== false
  );
}

export function asPreferencesObject(
  preferences: unknown
): Record<string, unknown> {
  if (
    preferences &&
    typeof preferences === "object" &&
    !Array.isArray(preferences)
  ) {
    return { ...(preferences as Record<string, unknown>) };
  }
  return {};
}

export function mergeAiEnabledPreference(
  preferences: unknown,
  aiEnabled: boolean
): Record<string, unknown> {
  return {
    ...asPreferencesObject(preferences),
    aiEnabled,
  };
}

function hasKey(value: string | undefined): boolean {
  return Boolean(value && value.trim());
}

/** Provider that will actually run, never exposing keys. */
export function resolveConfiguredProvider(
  env: NodeJS.ProcessEnv = process.env
): AiProviderName {
  const requested = (env.AI_PROVIDER ?? "").trim().toLowerCase();
  if (requested === "openai" && hasKey(env.OPENAI_API_KEY)) return "openai";
  if (requested === "anthropic" && hasKey(env.ANTHROPIC_API_KEY)) {
    return "anthropic";
  }
  if (requested === "xai" && hasKey(env.XAI_API_KEY)) return "xai";
  return "stub";
}
