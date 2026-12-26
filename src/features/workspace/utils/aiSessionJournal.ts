export const TENSION_AI_SESSION_OPTIONS = [
  {
    id: "get-the-story",
    title: "Get the story",
    description: "Explore what each part is experiencing and protecting",
  },
  {
    id: "work-toward-resolution",
    title: "Work toward resolution",
    description: "Find common ground and ease the tension",
  },
] as const;

export const LEGACY_TENSION_AI_SESSION_OPTION_IDS = [
  "work-through-tension",
  "see-what-each-part-protects",
  "find-common-ground",
  "summarize-whats-here",
] as const;

export const FREEFORM_AI_SESSION_OPTION_ID = "freeform";

export type TensionAiSessionOptionId =
  (typeof TENSION_AI_SESSION_OPTIONS)[number]["id"];

export type AiSessionRole = "guide" | "user";

export type AiSessionMessage = {
  id: string;
  role: AiSessionRole;
  text: string;
  timestamp: string;
};

export type AiSessionContent = {
  kind: "aiSession";
  optionId: string;
  title: string;
  messages: AiSessionMessage[];
};

export type StartAiSessionIntent = {
  optionId: string;
  title: string;
};

function newMessageId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function openingGuidePrompt(optionId: string, title: string): string {
  switch (optionId) {
    case "get-the-story":
      return "Let's get the story of this tension. What is each part experiencing, and what might it be protecting?";
    case "work-toward-resolution":
      return "Let's work toward resolution. Where might these parts find common ground?";
    case "work-through-tension":
      return "Let's work through this tension together. What feels most alive in it right now?";
    case "see-what-each-part-protects":
      return "Let's look at what each part is trying to protect. What do you notice first?";
    case "find-common-ground":
      return "Let's look for common ground between these parts. What matters to both of them?";
    case "summarize-whats-here":
      return "Let's gather what's here in this tension. What stands out as you look at it?";
    default:
      return `Let's begin: ${title}. What comes up as you sit with this?`;
  }
}

export function stubGuideReply(userText: string): string {
  const trimmed = userText.trim();
  return `Stubbed guide (no AI provider connected): I heard “${trimmed}”. What else comes up?`;
}

export function createAiSessionContent(
  intent: StartAiSessionIntent,
  now = new Date()
): AiSessionContent {
  return {
    kind: "aiSession",
    optionId: intent.optionId,
    title: intent.title,
    messages: [
      {
        id: newMessageId(),
        role: "guide",
        text: openingGuidePrompt(intent.optionId, intent.title),
        timestamp: now.toISOString(),
      },
    ],
  };
}

export function createFreeformAiSessionContent(
  userText: string,
  now = new Date()
): AiSessionContent | null {
  const trimmed = userText.trim();
  if (!trimmed) return null;
  return {
    kind: "aiSession",
    optionId: FREEFORM_AI_SESSION_OPTION_ID,
    title: "AI session",
    messages: [
      {
        id: newMessageId(),
        role: "user",
        text: trimmed,
        timestamp: now.toISOString(),
      },
    ],
  };
}

export function parseAiSessionContent(value: unknown): AiSessionContent | null {
  let parsed = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.kind !== "aiSession") return null;
  if (typeof record.optionId !== "string" || typeof record.title !== "string") {
    return null;
  }
  if (!Array.isArray(record.messages)) return null;

  const messages: AiSessionMessage[] = [];
  for (const item of record.messages) {
    if (!item || typeof item !== "object") return null;
    const message = item as Record<string, unknown>;
    if (
      typeof message.id !== "string" ||
      (message.role !== "guide" && message.role !== "user") ||
      typeof message.text !== "string" ||
      typeof message.timestamp !== "string"
    ) {
      return null;
    }
    messages.push({
      id: message.id,
      role: message.role,
      text: message.text,
      timestamp: message.timestamp,
    });
  }

  return {
    kind: "aiSession",
    optionId: record.optionId,
    title: record.title,
    messages,
  };
}

export function serializeAiSessionContent(content: AiSessionContent): string {
  return JSON.stringify(content);
}

export function aiSessionContentText(content: AiSessionContent): string {
  return content.messages
    .map((message) => message.text.trim())
    .filter((text) => text.length > 0)
    .join("\n");
}

export function appendAiSessionUserTurn(
  content: AiSessionContent,
  userText: string,
  now = new Date()
): AiSessionContent {
  const trimmed = userText.trim();
  if (!trimmed) return content;
  return {
    ...content,
    messages: [
      ...content.messages,
      {
        id: newMessageId(),
        role: "user",
        text: trimmed,
        timestamp: now.toISOString(),
      },
    ],
  };
}

export function appendAiSessionGuideTurn(
  content: AiSessionContent,
  guideText: string,
  now = new Date()
): AiSessionContent {
  const trimmed = guideText.trim();
  if (!trimmed) return content;
  return {
    ...content,
    messages: [
      ...content.messages,
      {
        id: newMessageId(),
        role: "guide",
        text: trimmed,
        timestamp: now.toISOString(),
      },
    ],
  };
}

export function appendAiSessionTurn(
  content: AiSessionContent,
  userText: string,
  now = new Date()
): AiSessionContent {
  const withUser = appendAiSessionUserTurn(content, userText, now);
  if (withUser === content) return content;
  return appendAiSessionGuideTurn(
    withUser,
    stubGuideReply(userText),
    new Date(now.getTime() + 1)
  );
}

export function lastAiSessionMessage(
  content: AiSessionContent
): AiSessionMessage | undefined {
  return content.messages[content.messages.length - 1];
}

export function aiSessionPreview(content: AiSessionContent, limit = 8): string {
  const lines = content.messages.slice(0, limit).map((message) => {
    const speaker = message.role === "guide" ? "Guide" : "You";
    return `${speaker}: ${message.text}`;
  });
  if (content.messages.length > limit) {
    lines.push(`... (${content.messages.length - limit} more)`);
  }
  return lines.join("\n");
}
