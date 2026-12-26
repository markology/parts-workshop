import { describe, expect, it } from "vitest";
import {
  aiSessionContentText,
  aiSessionPreview,
  appendAiSessionTurn,
  createAiSessionContent,
  createFreeformAiSessionContent,
  LEGACY_TENSION_AI_SESSION_OPTION_IDS,
  openingGuidePrompt,
  parseAiSessionContent,
  serializeAiSessionContent,
  stubGuideReply,
  TENSION_AI_SESSION_OPTIONS,
} from "./aiSessionJournal";

describe("ai session journal content", () => {
  it("offers the two current tension starter options", () => {
    expect(TENSION_AI_SESSION_OPTIONS.map((option) => option.id)).toEqual([
      "get-the-story",
      "work-toward-resolution",
    ]);
    expect(TENSION_AI_SESSION_OPTIONS[0]?.title).toBe("Get the story");
    expect(TENSION_AI_SESSION_OPTIONS[1]?.title).toBe("Work toward resolution");
  });

  it("creates a stubbed opening session for a tension option", () => {
    const session = createAiSessionContent({
      optionId: "get-the-story",
      title: "Get the story",
    });

    expect(session.kind).toBe("aiSession");
    expect(session.title).toBe("Get the story");
    expect(session.messages).toHaveLength(1);
    expect(session.messages[0]?.role).toBe("guide");
    expect(session.messages[0]?.text).toBe(
      openingGuidePrompt("get-the-story", "Get the story")
    );
  });

  it("starts a freeform session from the user's first message", () => {
    const session = createFreeformAiSessionContent("The critic is loud.");
    expect(session).not.toBeNull();
    expect(session?.optionId).toBe("freeform");
    expect(session?.messages).toHaveLength(2);
    expect(session?.messages[0]).toMatchObject({
      role: "user",
      text: "The critic is loud.",
    });
    expect(session?.messages[1]?.text).toBe(
      stubGuideReply("The critic is loud.")
    );
    expect(createFreeformAiSessionContent("   ")).toBeNull();
  });

  it("keeps opening prompts and parsing for earlier option IDs", () => {
    for (const optionId of LEGACY_TENSION_AI_SESSION_OPTION_IDS) {
      const session = createAiSessionContent({
        optionId,
        title: optionId,
      });
      expect(session.messages[0]?.text).toBe(
        openingGuidePrompt(optionId, optionId)
      );
      expect(parseAiSessionContent(serializeAiSessionContent(session))).toEqual(
        session
      );
    }
  });

  it("round-trips serialized session content", () => {
    const session = createAiSessionContent({
      optionId: "work-toward-resolution",
      title: "Work toward resolution",
    });
    const parsed = parseAiSessionContent(serializeAiSessionContent(session));
    expect(parsed).toEqual(session);
  });

  it("appends a user turn and a clearly stubbed guide reply", () => {
    const session = createAiSessionContent({
      optionId: "get-the-story",
      title: "Get the story",
    });
    const next = appendAiSessionTurn(session, "They both want safety.");
    expect(next.messages).toHaveLength(3);
    expect(next.messages[1]).toMatchObject({
      role: "user",
      text: "They both want safety.",
    });
    expect(next.messages[2]?.role).toBe("guide");
    expect(next.messages[2]?.text).toBe(
      stubGuideReply("They both want safety.")
    );
    expect(next.messages[2]?.text).toContain("no AI provider connected");
    expect(aiSessionContentText(next)).toContain("They both want safety.");
    expect(aiSessionPreview(next)).toContain("You: They both want safety.");
  });

  it("rejects text-thread arrays and unrelated objects", () => {
    expect(parseAiSessionContent([{ speakerId: "self", text: "hi" }])).toBeNull();
    expect(parseAiSessionContent({ root: { children: [] } })).toBeNull();
    expect(parseAiSessionContent("not-json")).toBeNull();
  });
});
