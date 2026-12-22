import { SCHEMA_VERSION } from "./constants";
import type { PassphraseWrap } from "./passphrase";

/**
 * Serialized into UserKey.wrappedMasterKey.
 * Standard tier may omit passphrase/recovery wraps (KMS holds the key).
 * Zero-Knowledge requires both passphrase and recovery wraps.
 */
export type MasterKeyEnvelope = {
  v: typeof SCHEMA_VERSION;
  passphrase?: PassphraseWrap;
  recovery?: PassphraseWrap;
};

export function createEmptyEnvelope(): MasterKeyEnvelope {
  return { v: SCHEMA_VERSION };
}

export function createZeroKnowledgeEnvelope(
  passphrase: PassphraseWrap,
  recovery: PassphraseWrap
): MasterKeyEnvelope {
  return {
    v: SCHEMA_VERSION,
    passphrase,
    recovery,
  };
}

export function serializeEnvelope(envelope: MasterKeyEnvelope): string {
  return JSON.stringify(envelope);
}

export function parseEnvelope(raw: string): MasterKeyEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid master key envelope JSON");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as MasterKeyEnvelope).v !== SCHEMA_VERSION
  ) {
    throw new Error("Unsupported or missing master key envelope version");
  }

  return parsed as MasterKeyEnvelope;
}

export function assertZeroKnowledgeEnvelope(
  envelope: MasterKeyEnvelope
): asserts envelope is MasterKeyEnvelope & {
  passphrase: PassphraseWrap;
  recovery: PassphraseWrap;
} {
  if (!envelope.passphrase || !envelope.recovery) {
    throw new Error(
      "Zero-Knowledge envelope requires passphrase and recovery wraps"
    );
  }
}
