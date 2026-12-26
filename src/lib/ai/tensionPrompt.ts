import type { AiTurnInput } from "@/lib/ai/provider";

function optionGuidance(optionId: string): string {
  switch (optionId) {
    case "get-the-story":
      return "Help the user get the story of this tension: what each part is experiencing, and what it might be protecting.";
    case "work-toward-resolution":
      return "Help the user work toward resolution: look for common ground and ways the tension might ease, without forcing an outcome.";
    case "freeform":
      return "Follow the user's lead. Stay with whatever they bring about this tension.";
    default:
      return "Stay with this tension and help the user notice what is here, one step at a time.";
  }
}

function partsContext(parts: AiTurnInput["parts"]): string {
  if (!parts || parts.length === 0) {
    return "No connected parts were provided.";
  }
  return parts
    .map((part) => {
      const label = part.label.trim() || "Unnamed part";
      const description = part.tensionDescription?.trim();
      return description ? `- ${label}: ${description}` : `- ${label}`;
    })
    .join("\n");
}

/**
 * Calm, IFS-aware placeholder prompt. Easy to iterate later.
 * Uses only the session option and the minimal tension slice.
 */
export function buildTensionSessionSystemPrompt(input: AiTurnInput): string {
  const title = input.tensionTitle?.trim();
  return [
    "You are a calm, curious guide for Internal Family Systems (IFS) parts work.",
    "Speak in plain language. Ask one question at a time. Do not diagnose, lecture, or rush.",
    "Stay with the user's own words. Do not invent parts, history, or feelings they have not named.",
    optionGuidance(input.optionId),
    title ? `This tension is called: ${title}.` : "This conversation is about a tension on the user's map.",
    "Connected parts and how they show up in this tension:",
    partsContext(input.parts),
    "Keep replies short: a brief reflection, then one open question.",
  ].join("\n");
}
