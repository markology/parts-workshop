/**
 * Client vault unlock helpers.
 * Standard: auto-unlock from /api/keys.
 * Zero-Knowledge: never auto-unlocks; caller must prompt for the passphrase.
 * Keys stay in memory only.
 */

import { importMasterKeyFromBase64 } from "./keys";
import { hasMasterKey, setMasterKey } from "./keyHolder";
import { unlockWithPassphrase } from "./clientVault";

export type KeyBundle = {
  vaultTier: "STANDARD" | "ZERO_KNOWLEDGE";
  keyVersion: number;
  hasUserKey: boolean;
  masterKeyBase64: string | null;
  wrappedMasterKey: string | null;
  hasRecoveryKey: boolean;
  hasKmsWrap: boolean;
  wrappedPartsBankKey?: string | null;
  wrappedJournalKey?: string | null;
};

export type VaultUnlockState =
  | { status: "unlocked"; bundle: KeyBundle }
  | { status: "needs-passphrase"; bundle: KeyBundle }
  | { status: "error"; error: string };

export async function fetchKeyBundle(): Promise<KeyBundle> {
  const res = await fetch("/api/keys");
  if (!res.ok) {
    throw new Error("Failed to load encryption keys");
  }
  return (await res.json()) as KeyBundle;
}

export async function ensureVaultUnlocked(): Promise<VaultUnlockState> {
  if (hasMasterKey()) {
    try {
      const bundle = await fetchKeyBundle();
      return { status: "unlocked", bundle };
    } catch (error) {
      return {
        status: "error",
        error: error instanceof Error ? error.message : "Failed to load keys",
      };
    }
  }

  try {
    const bundle = await fetchKeyBundle();
    if (bundle.vaultTier === "STANDARD" && bundle.masterKeyBase64) {
      const key = await importMasterKeyFromBase64(bundle.masterKeyBase64, true);
      setMasterKey(key);
      return { status: "unlocked", bundle };
    }
    if (bundle.vaultTier === "ZERO_KNOWLEDGE") {
      return { status: "needs-passphrase", bundle };
    }
    return { status: "error", error: "Encryption keys are not available" };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to unlock vault",
    };
  }
}

export async function unlockZeroKnowledgeVault(
  wrappedMasterKey: string,
  passphrase: string
): Promise<void> {
  await unlockWithPassphrase(wrappedMasterKey, passphrase);
}
