import { describe, expect, it } from "vitest";
import {
  aiSessionContentText,
  aiSessionPreview,
  appendAiSessionTurn,
  createAiSessionContent,
  openingGuidePrompt,
  parseAiSessionContent,
  serializeAiSessionContent,
  stubGuideReply,
} from "./aiSessionJournal";

describe("ai session journal content", () => {
  it("creates a stubbed opening session for a tension option", () => {
    const session = createAiSessionContent({
      optionId: "work-through-tension",
      title: "Work through this tension",
    });

    expect(session.kind).toBe("aiSession");
    expect(session.title).toBe("Work through this tension");
    expect(session.messages).toHaveLength(1);
    expect(session.messages[0]?.role).toBe("guide");
    expect(session.messages[0]?.text).toBe(
      openingGuidePrompt("work-through-tension", "Work through this tension")
    );
  });

  it("round-trips serialized session content", () => {
    const session = createAiSessionContent({
      optionId: "find-common-ground",
      title: "Find common ground",
    });
    const parsed = parseAiSessionContent(serializeAiSessionContent(session));
    expect(parsed).toEqual(session);
  });

  it("appends a user turn and a clearly stubbed guide reply", () => {
    const session = createAiSessionContent({
      optionId: "summarize-whats-here",
      title: "Summarize what's here",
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
