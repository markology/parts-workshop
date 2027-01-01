import type { AiTurnInput } from "@/lib/ai/provider";

export const TENSION_SESSION_LIMITS = {
  maxMessages: 40,
  maxMessageLength: 4000,
  maxParts: 12,
  maxLabelLength: 200,
  maxDescriptionLength: 1000,
  maxRoleLength: 80,
  maxNotesLength: 1000,
  maxOptionIdLength: 64,
  maxTitleLength: 200,
} as const;

function asTrimmedString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

export function parseTensionSessionPayload(
  body: unknown
): { ok: true; input: AiTurnInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid payload" };
  }

  const record = body as Record<string, unknown>;
  const optionId = asTrimmedString(
    record.optionId,
    TENSION_SESSION_LIMITS.maxOptionIdLength
  );
  if (!optionId) {
    return { ok: false, error: "optionId is required" };
  }

  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    return { ok: false, error: "messages are required" };
  }
  if (record.messages.length > TENSION_SESSION_LIMITS.maxMessages) {
    return { ok: false, error: "Too many messages" };
  }

  const messages: AiTurnInput["messages"] = [];
  for (const item of record.messages) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Invalid message" };
    }
    const message = item as Record<string, unknown>;
    if (message.role !== "guide" && message.role !== "user") {
      return { ok: false, error: "Invalid message role" };
    }
    const text = asTrimmedString(
      message.text,
      TENSION_SESSION_LIMITS.maxMessageLength
    );
    if (!text) {
      return { ok: false, error: "Message text is required" };
    }
    messages.push({ role: message.role, text });
  }

  let tensionTitle: string | undefined;
  if (record.tensionTitle !== undefined && record.tensionTitle !== null) {
    if (typeof record.tensionTitle !== "string") {
      return { ok: false, error: "Invalid tension title" };
    }
    const trimmed = record.tensionTitle.trim();
    if (trimmed.length > TENSION_SESSION_LIMITS.maxTitleLength) {
      return { ok: false, error: "Tension title is too long" };
    }
    tensionTitle = trimmed || undefined;
  }

  let parts: AiTurnInput["parts"];
  if (record.parts !== undefined && record.parts !== null) {
    if (!Array.isArray(record.parts)) {
      return { ok: false, error: "Invalid parts" };
    }
    if (record.parts.length > TENSION_SESSION_LIMITS.maxParts) {
      return { ok: false, error: "Too many parts" };
    }
    parts = [];
    for (const item of record.parts) {
      if (!item || typeof item !== "object") {
        return { ok: false, error: "Invalid part" };
      }
      const part = item as Record<string, unknown>;
      const label = asTrimmedString(
        part.label,
        TENSION_SESSION_LIMITS.maxLabelLength
      );
      if (!label) {
        return { ok: false, error: "Part label is required" };
      }
      let tensionDescription: string | undefined;
      if (
        part.tensionDescription !== undefined &&
        part.tensionDescription !== null
      ) {
        if (typeof part.tensionDescription !== "string") {
          return { ok: false, error: "Invalid tension description" };
        }
        const trimmed = part.tensionDescription.trim();
        if (trimmed.length > TENSION_SESSION_LIMITS.maxDescriptionLength) {
          return { ok: false, error: "Tension description is too long" };
        }
        tensionDescription = trimmed || undefined;
      }
      let role: string | undefined;
      if (part.role !== undefined && part.role !== null) {
        if (typeof part.role !== "string") {
          return { ok: false, error: "Invalid part role" };
        }
        const trimmed = part.role.trim();
        if (trimmed.length > TENSION_SESSION_LIMITS.maxRoleLength) {
          return { ok: false, error: "Part role is too long" };
        }
        role = trimmed || undefined;
      }
      let notes: string | undefined;
      if (part.notes !== undefined && part.notes !== null) {
        if (typeof part.notes !== "string") {
          return { ok: false, error: "Invalid part notes" };
        }
        const trimmed = part.notes.trim();
        if (trimmed.length > TENSION_SESSION_LIMITS.maxNotesLength) {
          return { ok: false, error: "Part notes are too long" };
        }
        notes = trimmed || undefined;
      }
      parts.push({ label, tensionDescription, role, notes });
    }
  }

  return {
    ok: true,
    input: { optionId, tensionTitle, parts, messages },
  };
}
