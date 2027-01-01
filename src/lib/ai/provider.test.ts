import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubGuideReply } from "@/features/workspace/utils/aiSessionJournal";
import {
  buildOpenAiResponsesBody,
  completeTensionSessionTurn,
  DEFAULT_OPENAI_MODEL,
  OPENAI_MAX_OUTPUT_TOKENS,
  OPENAI_REASONING_EFFORT,
  OPENAI_RESPONSES_URL,
  type AiTurnInput,
} from "./provider";
import { buildTensionSessionSystemPrompt } from "./tensionPrompt";

const ENV_KEYS = [
  "AI_PROVIDER",
  "AI_MODEL",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "XAI_API_KEY",
] as const;

const originalEnv: Record<string, string | undefined> = {};

const input: AiTurnInput = {
  optionId: "get-the-story",
  tensionTitle: "Push / Pull",
  parts: [
    {
      label: "Inner Critic",
      role: "manager",
      notes: "Keeps standards high so nothing falls apart.",
      tensionDescription: "Critic pushes for more productivity",
    },
  ],
  messages: [
    { role: "guide", text: "Let's get the story of this tension." },
    { role: "user", text: "The critic is loud today." },
  ],
};

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    json: async () => body,
  } as Response;
}

function openaiResponsesPayload(text: string) {
  return {
    status: "completed",
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text }],
      },
    ],
  };
}

describe("completeTensionSessionTurn", () => {
  beforeEach(() => {
    for (const key of ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("falls back to the stub when no provider key is set", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn(input);

    expect(result).toEqual({
      reply: stubGuideReply("The critic is loud today."),
      provider: "stub",
      model: "stub",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the stub when the selected provider key is missing", async () => {
    process.env.AI_PROVIDER = "openai";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn(input);

    expect(result.provider).toBe("stub");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls the OpenAI Responses API with gpt-6.2-sol defaults and no temperature", async () => {
    process.env.AI_PROVIDER = "OpenAI";
    process.env.OPENAI_API_KEY = "test-openai-key";
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(openaiResponsesPayload("What is the critic protecting?"))
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn(input);

    expect(result).toEqual({
      reply: "What is the critic protecting?",
      provider: "openai",
      model: DEFAULT_OPENAI_MODEL,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(OPENAI_RESPONSES_URL);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-openai-key"
    );
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual(
      buildOpenAiResponsesBody({ model: DEFAULT_OPENAI_MODEL, input })
    );
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.max_output_tokens).toBe(OPENAI_MAX_OUTPUT_TOKENS);
    expect(body.reasoning).toEqual({ effort: OPENAI_REASONING_EFFORT });
    expect(body.store).toBe(false);
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("messages");
    const turns = body.input as Array<{ role: string; content: string }>;
    expect(turns[0]?.role).toBe("developer");
    expect(turns[0]?.content).toBe(buildTensionSessionSystemPrompt(input));
    expect(turns[0]?.content).toContain('The person chose "Get the story."');
    expect(turns[1]).toEqual({
      role: "assistant",
      content: "Let's get the story of this tension.",
    });
    expect(turns[2]).toEqual({
      role: "user",
      content: "The critic is loud today.",
    });
  });

  it("uses AI_MODEL from env for the OpenAI Responses request", async () => {
    process.env.AI_PROVIDER = "openai";
    process.env.AI_MODEL = "gpt-6.2-sol";
    process.env.OPENAI_API_KEY = "test-openai-key";
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(openaiResponsesPayload("Where do you notice this part?"))
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn({
      ...input,
      optionId: "work-toward-resolution",
    });

    expect(result.model).toBe("gpt-6.2-sol");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      model: string;
      input: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.input[0]?.content).toContain(
      'The person chose "Work toward resolution."'
    );
  });

  it("calls the Anthropic Messages API with a separate system prompt", async () => {
    process.env.AI_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    process.env.AI_MODEL = "claude-test-model";
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        content: [{ type: "text", text: "Where do you feel this pull?" }],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn(input);

    expect(result).toEqual({
      reply: "Where do you feel this pull?",
      provider: "anthropic",
      model: "claude-test-model",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe(
      "test-anthropic-key"
    );
    const body = JSON.parse(String(init.body)) as {
      model: string;
      system: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe("claude-test-model");
    expect(body.system).toContain("Push / Pull");
    expect(body.messages).toEqual([
      { role: "assistant", content: "Let's get the story of this tension." },
      { role: "user", content: "The critic is loud today." },
    ]);
  });

  it("calls the xAI OpenAI-compatible chat completions endpoint", async () => {
    process.env.AI_PROVIDER = "xai";
    process.env.XAI_API_KEY = "test-xai-key";
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: "What else comes up?" } }],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await completeTensionSessionTurn(input);

    expect(result).toEqual({
      reply: "What else comes up?",
      provider: "xai",
      model: "grok-4-fast-non-reasoning",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.x.ai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-xai-key"
    );
    const body = JSON.parse(String(init.body)) as { model: string };
    expect(body.model).toBe("grok-4-fast-non-reasoning");
  });
});
