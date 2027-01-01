import { stubGuideReply } from "@/features/workspace/utils/aiSessionJournal";
import {
  resolveConfiguredProvider,
  type AiProviderName,
} from "@/lib/ai/preferences";
import { buildTensionSessionSystemPrompt } from "@/lib/ai/tensionPrompt";

export type AiTurnPart = {
  label: string;
  tensionDescription?: string;
  role?: string;
  notes?: string;
};

export type AiTurnInput = {
  optionId: string;
  tensionTitle?: string;
  parts?: AiTurnPart[];
  messages: Array<{ role: "guide" | "user"; text: string }>;
};

export type AiTurnResult = {
  reply: string;
  provider: "stub" | "openai" | "anthropic" | "xai";
  model: string;
};

export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
export const DEFAULT_OPENAI_MODEL = "gpt-6.2-sol";
export const OPENAI_MAX_OUTPUT_TOKENS = 4096;
export const OPENAI_REASONING_EFFORT = "low";

const DEFAULT_MODELS: Record<Exclude<AiProviderName, "stub">, string> = {
  openai: DEFAULT_OPENAI_MODEL,
  anthropic: "claude-sonnet-4-20250514",
  xai: "grok-4-fast-non-reasoning",
};

function lastUserText(messages: AiTurnInput["messages"]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === "user" && messages[i]?.text.trim()) {
      return messages[i].text;
    }
  }
  return "";
}

function stubTurn(input: AiTurnInput): AiTurnResult {
  const userText = lastUserText(input.messages) || "I'm here.";
  return {
    reply: stubGuideReply(userText),
    provider: "stub",
    model: "stub",
  };
}

function conversationMessages(input: AiTurnInput): Array<{
  role: "assistant" | "user";
  content: string;
}> {
  return input.messages.map((message) => ({
    role: message.role === "guide" ? ("assistant" as const) : ("user" as const),
    content: message.text,
  }));
}

function chatMessages(input: AiTurnInput): Array<{
  role: "system" | "assistant" | "user";
  content: string;
}> {
  return [
    { role: "system", content: buildTensionSessionSystemPrompt(input) },
    ...conversationMessages(input),
  ];
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function buildOpenAiResponsesBody(params: {
  model: string;
  input: AiTurnInput;
}): {
  model: string;
  input: Array<{ role: "developer" | "assistant" | "user"; content: string }>;
  max_output_tokens: number;
  store: false;
  reasoning: { effort: string };
} {
  return {
    model: params.model,
    input: [
      {
        role: "developer",
        content: buildTensionSessionSystemPrompt(params.input),
      },
      ...conversationMessages(params.input),
    ],
    max_output_tokens: OPENAI_MAX_OUTPUT_TOKENS,
    store: false,
    reasoning: { effort: OPENAI_REASONING_EFFORT },
  };
}

function extractOpenAiChatReply(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: { content?: unknown } }).message;
  return typeof message?.content === "string" && message.content.trim()
    ? message.content.trim()
    : null;
}

export function extractOpenAiResponsesReply(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as {
    output?: unknown;
    output_text?: unknown;
    status?: unknown;
  };

  if (typeof record.output_text === "string" && record.output_text.trim()) {
    return record.output_text.trim();
  }

  const output = Array.isArray(record.output) ? record.output : [];
  const messageItems = output.filter(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as { type?: unknown }).type === "message"
  ) as Array<{ phase?: unknown; content?: unknown }>;
  const visible = messageItems.filter((item) => item.phase !== "commentary");
  const text = visible
    .map((item) => {
      const content = Array.isArray(item.content) ? item.content : [];
      return content
        .map((block) =>
          block &&
          typeof block === "object" &&
          (block as { type?: unknown }).type === "output_text" &&
          typeof (block as { text?: unknown }).text === "string"
            ? (block as { text: string }).text
            : ""
        )
        .join("");
    })
    .filter((value) => value.trim().length > 0)
    .join("\n\n")
    .trim();

  return text || null;
}

function extractAnthropicReply(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const content = (payload as { content?: unknown }).content;
  if (!Array.isArray(content)) return null;
  const texts = content
    .map((block) =>
      block &&
      typeof block === "object" &&
      (block as { type?: unknown }).type === "text" &&
      typeof (block as { text?: unknown }).text === "string"
        ? (block as { text: string }).text
        : ""
    )
    .filter((text) => text.trim().length > 0);
  const joined = texts.join("\n").trim();
  return joined || null;
}

async function completeOpenAiResponses(params: {
  apiKey: string;
  model: string;
  input: AiTurnInput;
}): Promise<string> {
  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(
      buildOpenAiResponsesBody({ model: params.model, input: params.input })
    ),
  });

  if (!response.ok) {
    throw new Error("AI provider request failed");
  }

  const payload = await readJson(response);
  const status =
    payload && typeof payload === "object"
      ? (payload as { status?: unknown }).status
      : null;
  if (typeof status === "string" && status !== "completed") {
    throw new Error("AI provider returned an incomplete reply");
  }

  const reply = extractOpenAiResponsesReply(payload);
  if (!reply) {
    throw new Error("AI provider returned an empty reply");
  }
  return reply;
}

async function completeOpenAiCompatible(params: {
  url: string;
  apiKey: string;
  model: string;
  input: AiTurnInput;
}): Promise<string> {
  const response = await fetch(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: chatMessages(params.input),
      max_tokens: 500,
      temperature: 0.4,
    }),
  });

  if (!response.ok) {
    throw new Error("AI provider request failed");
  }

  const reply = extractOpenAiChatReply(await readJson(response));
  if (!reply) {
    throw new Error("AI provider returned an empty reply");
  }
  return reply;
}

async function completeAnthropic(params: {
  apiKey: string;
  model: string;
  input: AiTurnInput;
}): Promise<string> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 500,
      system: buildTensionSessionSystemPrompt(params.input),
      messages: conversationMessages(params.input),
    }),
  });

  if (!response.ok) {
    throw new Error("AI provider request failed");
  }

  const reply = extractAnthropicReply(await readJson(response));
  if (!reply) {
    throw new Error("AI provider returned an empty reply");
  }
  return reply;
}

export async function completeTensionSessionTurn(
  input: AiTurnInput
): Promise<AiTurnResult> {
  const provider = resolveConfiguredProvider();
  if (provider === "stub") {
    return stubTurn(input);
  }

  const model = process.env.AI_MODEL?.trim() || DEFAULT_MODELS[provider];

  if (provider === "openai") {
    const reply = await completeOpenAiResponses({
      apiKey: process.env.OPENAI_API_KEY!.trim(),
      model,
      input,
    });
    return { reply, provider, model };
  }

  if (provider === "anthropic") {
    const reply = await completeAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY!.trim(),
      model,
      input,
    });
    return { reply, provider, model };
  }

  const reply = await completeOpenAiCompatible({
    url: "https://api.x.ai/v1/chat/completions",
    apiKey: process.env.XAI_API_KEY!.trim(),
    model,
    input,
  });
  return { reply, provider: "xai", model };
}
