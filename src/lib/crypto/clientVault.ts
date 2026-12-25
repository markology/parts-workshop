/**
 * Browser helpers for vault unlock / Zero-Knowledge upgrade flows.
 * Operates on in-memory keys only — never localStorage.
 */

import {
  createZeroKnowledgeEnvelope,
  serializeEnvelope,
  parseEnvelope,
  assertZeroKnowledgeEnvelope,
} from "./envelope";
import {
  exportMasterKeyToBase64,
  importMasterKeyFromBase64,
  generateMasterKey,
} from "./keys";
import {
  wrapMasterKeyWithPassphrase,
  unwrapMasterKeyWithPassphrase,
} from "./passphrase";
import {
  generateRecoveryKey,
  hashRecoveryKey,
  wrapMasterKeyWithRecoveryKey,
  unwrapMasterKeyWithRecoveryKey,
} from "./recovery";
import { setMasterKey, clearKeys, cancelDeferredClearKeys } from "./keyHolder";

export type VaultUpgradePrepared = {
  recoveryKey: string;
  wrappedMasterKey: string;
  recoveryKeyHash: string;
};

/**
 * Prepare a Zero-Knowledge upgrade from an unlocked STANDARD master key.
 * Generates a Recovery Key and wraps the UMK with passphrase + recovery.
 */
export async function prepareZeroKnowledgeUpgrade(
  masterKeyBase64: string,
  vaultPassphrase: string
): Promise<VaultUpgradePrepared> {
  const masterKey = await importMasterKeyFromBase64(masterKeyBase64, true);
  const recoveryKey = generateRecoveryKey();

  const passphraseWrap = await wrapMasterKeyWithPassphrase(
    masterKey,
    vaultPassphrase
  );
  const recoveryWrap = await wrapMasterKeyWithRecoveryKey(
    masterKey,
    recoveryKey
  );
  const recoveryKeyHash = await hashRecoveryKey(recoveryKey);

  const wrappedMasterKey = serializeEnvelope(
    createZeroKnowledgeEnvelope(passphraseWrap, recoveryWrap)
  );

  setMasterKey(masterKey);

  return { recoveryKey, wrappedMasterKey, recoveryKeyHash };
}

/** Unlock a ZK vault with the vault passphrase; stores UMK in memory. */
export async function unlockWithPassphrase(
  wrappedMasterKeyJson: string,
  passphrase: string
): Promise<CryptoKey> {
  const envelope = parseEnvelope(wrappedMasterKeyJson);
  assertZeroKnowledgeEnvelope(envelope);
  const masterKey = await unwrapMasterKeyWithPassphrase(
    envelope.passphrase,
    passphrase,
    true
  );
  setMasterKey(masterKey);
  return masterKey;
}

/** Unlock a ZK vault with the Recovery Key; stores UMK in memory. */
export async function unlockWithRecoveryKey(
  wrappedMasterKeyJson: string,
  recoveryKey: string
): Promise<CryptoKey> {
  const envelope = parseEnvelope(wrappedMasterKeyJson);
  assertZeroKnowledgeEnvelope(envelope);
  const masterKey = await unwrapMasterKeyWithRecoveryKey(
    envelope.recovery,
    recoveryKey,
    true
  );
  setMasterKey(masterKey);
  return masterKey;
}

/**
 * After recovery unlock: re-wrap with a new passphrase (keep or refresh recovery).
 */
export async function rewrapAfterRecovery(options: {
  masterKey: CryptoKey;
  newPassphrase: string;
  recoveryKey: string;
}): Promise<{ wrappedMasterKey: string; recoveryKeyHash: string }> {
  const passphraseWrap = await wrapMasterKeyWithPassphrase(
    options.masterKey,
    options.newPassphrase
  );
  const recoveryWrap = await wrapMasterKeyWithRecoveryKey(
    options.masterKey,
    options.recoveryKey
  );
  const recoveryKeyHash = await hashRecoveryKey(options.recoveryKey);

  return {
    wrappedMasterKey: serializeEnvelope(
      createZeroKnowledgeEnvelope(passphraseWrap, recoveryWrap)
    ),
    recoveryKeyHash,
  };
}

/**
 * Regenerate Recovery Key while unlocked. Returns the new key (show once).
 */
export async function prepareRecoveryKeyRegeneration(
  masterKey: CryptoKey,
  vaultPassphrase: string
): Promise<VaultUpgradePrepared> {
  const recoveryKey = generateRecoveryKey();
  const passphraseWrap = await wrapMasterKeyWithPassphrase(
    masterKey,
    vaultPassphrase
  );
  const recoveryWrap = await wrapMasterKeyWithRecoveryKey(
    masterKey,
    recoveryKey
  );
  const recoveryKeyHash = await hashRecoveryKey(recoveryKey);

  return {
    recoveryKey,
    wrappedMasterKey: serializeEnvelope(
      createZeroKnowledgeEnvelope(passphraseWrap, recoveryWrap)
    ),
    recoveryKeyHash,
  };
}

export function downloadRecoveryKeyFile(recoveryKey: string): void {
  if (typeof document === "undefined") return;
  const contents = [
    "Parts Studio — Zero-Knowledge Vault Recovery Key",
    "",
    "Store this file offline. Anyone with this key can reset your vault passphrase.",
    "Parts Studio cannot recover your data without it.",
    "",
    recoveryKey,
    "",
  ].join("\n");

  const blob = new Blob([contents], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "parts-studio-recovery-key.txt";
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  throw new Error("Clipboard is not available");
}

export { cancelDeferredClearKeys, clearKeys, exportMasterKeyToBase64, generateMasterKey, setMasterKey };
