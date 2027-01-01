import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AiTurnInput } from "@/lib/ai/provider";

const PROMPT_DIR = join(process.cwd(), "src", "lib", "ai", "prompts");

const MODE_PROMPT_FILES = {
  "get-the-story": "get-the-story.md",
  "work-toward-resolution": "work-toward-resolution.md",
} as const;

type TensionSessionMode = keyof typeof MODE_PROMPT_FILES;

const promptCache = new Map<string, string>();

function loadPromptTemplate(filename: string): string {
  const cached = promptCache.get(filename);
  if (cached) return cached;
  const text = readFileSync(join(PROMPT_DIR, filename), "utf8");
  promptCache.set(filename, text);
  return text;
}

function isTensionSessionMode(optionId: string): optionId is TensionSessionMode {
  return optionId === "get-the-story" || optionId === "work-toward-resolution";
}

function fillPlaceholders(
  template: string,
  tensionTitle: string,
  partsContext: string
): string {
  return template
    .replaceAll("{{tensionTitle}}", tensionTitle)
    .replaceAll("{{partsContext}}", partsContext);
}

function optionGuidance(optionId: string): string {
  switch (optionId) {
    case "freeform":
      return "Follow the user's lead. Stay with whatever they bring about this tension.";
    default:
      return "Stay with this tension and help the user notice what is here, one step at a time.";
  }
}

export function formatTensionPartsContext(parts: AiTurnInput["parts"]): string {
  if (!parts || parts.length === 0) {
    return "No connected parts were provided.";
  }
  return parts
    .map((part) => {
      const label = part.label.trim() || "Unnamed part";
      const lines = [`- ${label}`];
      const role = part.role?.trim();
      const notes = part.notes?.trim();
      const description = part.tensionDescription?.trim();
      if (role) lines.push(`  Role: ${role}`);
      if (notes) lines.push(`  Notes: ${notes}`);
      if (description) lines.push(`  In this tension: ${description}`);
      return lines.join("\n");
    })
    .join("\n");
}

function fallbackSystemPrompt(input: AiTurnInput): string {
  const title = input.tensionTitle?.trim();
  return [
    "You are a calm, curious guide for Internal Family Systems (IFS) parts work.",
    "Speak in plain language. Ask one question at a time. Do not diagnose, lecture, or rush.",
    "Stay with the user's own words. Do not invent parts, history, or feelings they have not named.",
    optionGuidance(input.optionId),
    title
      ? `This tension is called: ${title}.`
      : "This conversation is about a tension on the user's map.",
    "Connected parts and how they show up in this tension:",
    formatTensionPartsContext(input.parts),
    "Keep replies short: a brief reflection, then one open question.",
  ].join("\n");
}

/**
 * System prompt for a tension AI turn.
 * "Get the story" and "Work toward resolution" use the tuned v6 guide prompts.
 * Other session types keep the shorter placeholder prompt.
 */
export function buildTensionSessionSystemPrompt(input: AiTurnInput): string {
  if (!isTensionSessionMode(input.optionId)) {
    return fallbackSystemPrompt(input);
  }

  const title = input.tensionTitle?.trim() || "Untitled tension";
  const template = loadPromptTemplate(MODE_PROMPT_FILES[input.optionId]);
  return fillPlaceholders(
    template,
    title,
    formatTensionPartsContext(input.parts)
  );
}
