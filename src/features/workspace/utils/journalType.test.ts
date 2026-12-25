import { describe, expect, it } from "vitest";
import {
  getJournalModeFromType,
  getJournalTypeLabel,
  normalizeJournalType,
  resolveJournalDrawerEditor,
} from "./journalType";

describe("journal type validation", () => {
  it("accepts normal, textThread, and aiSession", () => {
    expect(normalizeJournalType("normal")).toBe("normal");
    expect(normalizeJournalType("textThread")).toBe("textThread");
    expect(normalizeJournalType("aiSession")).toBe("aiSession");
  });

  it("rejects unknown or empty journal types", () => {
    expect(normalizeJournalType("chat")).toBeNull();
    expect(normalizeJournalType("")).toBeNull();
    expect(normalizeJournalType(null)).toBeNull();
    expect(normalizeJournalType(undefined)).toBeNull();
  });

  it("labels each journal type in plain words", () => {
    expect(getJournalTypeLabel("normal")).toBe("Journal");
    expect(getJournalTypeLabel("textThread")).toBe("Text thread");
    expect(getJournalTypeLabel("aiSession")).toBe("AI session");
    expect(getJournalTypeLabel(null)).toBe("Journal");
  });
});

describe("journal drawer routing", () => {
  it("opens the matching editor for each journal type", () => {
    expect(getJournalModeFromType("normal")).toBe("normal");
    expect(getJournalModeFromType("textThread")).toBe("textThread");
    expect(getJournalModeFromType("aiSession")).toBe("aiSession");
  });

  it("forces impression journals onto the normal editor", () => {
    expect(
      getJournalModeFromType("aiSession", { isImpression: true })
    ).toBe("normal");
    expect(
      getJournalModeFromType("textThread", { isImpression: true })
    ).toBe("normal");
  });

  it("routes History selections and new AI sessions to the right drawer view", () => {
    expect(
      resolveJournalDrawerEditor({
        journalMode: null,
        activeEntryId: null,
        showJournalModeSelection: true,
        isImpressionJournal: false,
      })
    ).toBe("modeSelection");

    expect(
      resolveJournalDrawerEditor({
        journalMode: "aiSession",
        activeEntryId: null,
        showJournalModeSelection: false,
        isImpressionJournal: false,
      })
    ).toBe("aiSession");

    expect(
      resolveJournalDrawerEditor({
        journalMode: "aiSession",
        activeEntryId: "entry-1",
        showJournalModeSelection: false,
        isImpressionJournal: false,
      })
    ).toBe("aiSession");

    expect(
      resolveJournalDrawerEditor({
        journalMode: "textThread",
        activeEntryId: "entry-2",
        showJournalModeSelection: false,
        isImpressionJournal: false,
      })
    ).toBe("textThread");

    expect(
      resolveJournalDrawerEditor({
        journalMode: "normal",
        activeEntryId: "entry-3",
        showJournalModeSelection: false,
        isImpressionJournal: false,
      })
    ).toBe("normal");
  });
});
