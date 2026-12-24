import {
  decryptPayload,
  encryptPayload,
  type EncryptedPayload,
} from "@/lib/crypto/payload";
import type { JournalLegacyPlaintext, JournalPayload } from "./types";

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asSpeakers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseJsonIfNeeded(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

export function toJournalPayload(
  source: Partial<JournalLegacyPlaintext> | JournalPayload
): JournalPayload {
  return {
    v: 1,
    title: asString(source.title),
    content: asString(source.content),
    contentJson: parseJsonIfNeeded(source.contentJson ?? null),
    contentText: asString(source.contentText),
    contentHtml: asString(source.contentHtml),
    speakers: asSpeakers(source.speakers),
  };
}

export function payloadsEqual(a: JournalPayload, b: JournalPayload): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Encrypt a legacy payload, decrypt it, and confirm the round trip matches.
 * Returns null when encryption or the comparison fails so the caller can
 * leave the original row untouched.
 */
export async function sealLegacyJournalPayload(
  source: Partial<JournalLegacyPlaintext> | JournalPayload,
  key: CryptoKey
): Promise<{ payload: JournalPayload; encrypted: EncryptedPayload } | null> {
  try {
    const payload = toJournalPayload(source);
    const encrypted = await encryptPayload(payload, key);
    const roundTrip = toJournalPayload(
      await decryptPayload<JournalPayload>(encrypted, key)
    );
    if (!payloadsEqual(payload, roundTrip)) {
      return null;
    }
    return { payload, encrypted };
  } catch {
    return null;
  }
}

export function hasLegacyPlaintext(entry: {
  ciphertext?: string | null;
  title?: string | null;
  content?: string | null;
  contentJson?: unknown;
  contentText?: string | null;
  contentHtml?: string | null;
  speakers?: string[] | null;
}): boolean {
  if (entry.ciphertext) return false;
  return Boolean(
    (entry.title && entry.title.length > 0) ||
      (entry.content && entry.content.length > 0) ||
      entry.contentJson != null ||
      (entry.contentText && entry.contentText.length > 0) ||
      (entry.contentHtml && entry.contentHtml.length > 0) ||
      (entry.speakers && entry.speakers.length > 0)
  );
}

export function extractLegacyPlaintext(entry: {
  title?: string | null;
  content?: string | null;
  contentJson?: unknown;
  contentText?: string | null;
  contentHtml?: string | null;
  speakers?: string[] | null;
}): JournalLegacyPlaintext {
  return {
    title: entry.title ?? null,
    content: entry.content ?? null,
    contentJson: entry.contentJson ?? null,
    contentText: entry.contentText ?? null,
    contentHtml: entry.contentHtml ?? null,
    speakers: asSpeakers(entry.speakers),
  };
}
