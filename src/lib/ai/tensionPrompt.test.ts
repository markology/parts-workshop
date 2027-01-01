import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AiTurnInput } from "./provider";
import {
  buildTensionSessionSystemPrompt,
  formatTensionPartsContext,
} from "./tensionPrompt";

const promptsDir = join(process.cwd(), "src", "lib", "ai", "prompts");

const baseInput: AiTurnInput = {
  optionId: "get-the-story",
  tensionTitle: "Push / Pull",
  parts: [
    {
      label: "Inner Critic",
      role: "manager",
      notes: "Keeps standards high so nothing falls apart.",
      tensionDescription: "Critic pushes for more productivity",
    },
    {
      label: "Busy Protector",
      role: "firefighter",
      notes: "Fills the calendar so hard feelings stay far away.",
      tensionDescription: "Protector numbs with busywork",
    },
  ],
  messages: [{ role: "user", text: "The critic is loud today." }],
};

function loadTemplate(filename: string): string {
  return readFileSync(join(promptsDir, filename), "utf8");
}

describe("buildTensionSessionSystemPrompt", () => {
  it("fills the Get the story v6 prompt with the tension title and parts context", () => {
    const prompt = buildTensionSessionSystemPrompt(baseInput);
    const template = loadTemplate("get-the-story.md");
    const expected = template
      .replaceAll("{{tensionTitle}}", "Push / Pull")
      .replaceAll("{{partsContext}}", formatTensionPartsContext(baseInput.parts));

    expect(prompt).toBe(expected);
    expect(prompt).toContain('The person chose "Get the story."');
    expect(prompt).toContain("The tension: Push / Pull");
    expect(prompt).toContain("- Inner Critic");
    expect(prompt).toContain("Role: manager");
    expect(prompt).toContain("Notes: Keeps standards high so nothing falls apart.");
    expect(prompt).toContain("In this tension: Critic pushes for more productivity");
    expect(prompt).not.toContain("{{tensionTitle}}");
    expect(prompt).not.toContain("{{partsContext}}");
    expect(prompt).not.toContain('The person chose "Work toward resolution."');
  });

  it("fills the Work toward resolution v6 prompt for that mode", () => {
    const prompt = buildTensionSessionSystemPrompt({
      ...baseInput,
      optionId: "work-toward-resolution",
    });
    const template = loadTemplate("work-toward-resolution.md");
    const expected = template
      .replaceAll("{{tensionTitle}}", "Push / Pull")
      .replaceAll("{{partsContext}}", formatTensionPartsContext(baseInput.parts));

    expect(prompt).toBe(expected);
    expect(prompt).toContain('The person chose "Work toward resolution."');
    expect(prompt).toContain("The tension: Push / Pull");
    expect(prompt).toContain("- Busy Protector");
    expect(prompt).not.toContain("{{tensionTitle}}");
    expect(prompt).not.toContain("{{partsContext}}");
    expect(prompt).not.toContain('The person chose "Get the story."');
  });

  it("keeps the shorter placeholder prompt for freeform sessions", () => {
    const prompt = buildTensionSessionSystemPrompt({
      ...baseInput,
      optionId: "freeform",
    });

    expect(prompt).toContain("Follow the user's lead.");
    expect(prompt).toContain("Push / Pull");
    expect(prompt).toContain("Inner Critic");
    expect(prompt).not.toContain('The person chose "Get the story."');
    expect(prompt).not.toContain('The person chose "Work toward resolution."');
  });
});
