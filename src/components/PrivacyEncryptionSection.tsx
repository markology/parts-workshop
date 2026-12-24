"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Shield,
  ShieldCheck,
} from "lucide-react";
import {
  cancelDeferredClearKeys,
  clearKeys,
  copyText,
  downloadRecoveryKeyFile,
  prepareRecoveryKeyRegeneration,
  prepareZeroKnowledgeUpgrade,
  rewrapAfterRecovery,
  setMasterKey,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
} from "@/lib/crypto/clientVault";
import { importMasterKeyFromBase64 } from "@/lib/crypto/keys";

type VaultTier = "STANDARD" | "ZERO_KNOWLEDGE";

type KeyBundle = {
  vaultTier: VaultTier;
  keyVersion: number;
  hasUserKey: boolean;
  masterKeyBase64: string | null;
  wrappedMasterKey: string | null;
  hasRecoveryKey: boolean;
  hasKmsWrap: boolean;
};

type Props = {
  hasPassword: boolean;
};

type Step =
  | "idle"
  | "confirm"
  | "show-recovery"
  | "regenerate"
  | "reset-passphrase";

const PrivacyEncryptionSection = ({ hasPassword }: Props) => {
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<KeyBundle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [busy, setBusy] = useState(false);

  const [passphrase, setPassphrase] = useState("");
  const [passphraseConfirm, setPassphraseConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [ackSaved, setAckSaved] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const applyBundle = useCallback(async (data: KeyBundle) => {
    setBundle(data);
    setLoadError(null);
    if (data.vaultTier === "STANDARD" && data.masterKeyBase64) {
      const key = await importMasterKeyFromBase64(data.masterKeyBase64, true);
      setMasterKey(key);
    }
  }, []);

  const loadBundle = useCallback(async (): Promise<KeyBundle | null> => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/keys");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load encryption settings");
      }
      const next = data as KeyBundle;
      await applyBundle(next);
      return next;
    } catch (error) {
      console.error(error);
      const message =
        error instanceof Error
          ? error.message
          : "Could not load encryption settings";
      setBundle(null);
      setLoadError(message);
      toast.error(message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [applyBundle]);

  useEffect(() => {
    cancelDeferredClearKeys();
    loadBundle();
    return () => {
      clearKeys();
    };
  }, [loadBundle]);

  const resetUpgradeForm = () => {
    setPassphrase("");
    setPassphraseConfirm("");
    setCurrentPassword("");
    setAckSaved(false);
    setRecoveryKey(null);
    setRecoveryKeyInput("");
    setFormError(null);
    setCopied(false);
    setStep("idle");
  };

  const startUpgrade = async () => {
    // Ensure Standard master key is provisioned/unlocked before showing the form
    // (covers failed first load and sessions opened before keys were ready).
    let next = bundle;
    if (!next?.masterKeyBase64) {
      next = await loadBundle();
    }
    if (!next?.masterKeyBase64) {
      toast.error(
        "Master key is not available. Check that encryption keys can load, then try again."
      );
      return;
    }
    setStep("confirm");
    setAckSaved(false);
    setRecoveryKey(null);
  };

  const handleEnableZeroKnowledge = async () => {
    if (passphrase.length < 8) {
      toast.error("Vault passphrase must be at least 8 characters.");
      return;
    }
    if (passphrase !== passphraseConfirm) {
      toast.error("Passphrases do not match.");
      return;
    }
    if (hasPassword && !currentPassword) {
      toast.error("Enter your account password to confirm.");
      return;
    }

    setBusy(true);
    try {
      let masterKeyBase64 = bundle?.masterKeyBase64 ?? null;
      if (!masterKeyBase64) {
        const refreshed = await loadBundle();
        masterKeyBase64 = refreshed?.masterKeyBase64 ?? null;
      }
      if (!masterKeyBase64) {
        throw new Error(
          "Master key is not available. Encryption keys failed to unlock — retry after the page loads successfully."
        );
      }

      const prepared = await prepareZeroKnowledgeUpgrade(
        masterKeyBase64,
        passphrase
      );

      const res = await fetch("/api/keys/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wrappedMasterKey: prepared.wrappedMasterKey,
          recoveryKeyHash: prepared.recoveryKeyHash,
          currentPassword: hasPassword ? currentPassword : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Upgrade failed");
      }

      setBundle(data as KeyBundle);
      setRecoveryKey(prepared.recoveryKey);
      setStep("show-recovery");
      setCurrentPassword("");
      toast.success("Zero-Knowledge Vault enabled");
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : "Could not enable Zero-Knowledge"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!recoveryKey) return;
    try {
      await copyText(recoveryKey);
      setCopied(true);
      toast.success("Recovery key copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — download the .txt file instead.");
    }
  };

  const handleDownloadRecovery = () => {
    if (!recoveryKey) return;
    downloadRecoveryKeyFile(recoveryKey);
    toast.success("Recovery key downloaded");
  };

  const finishRecoveryReveal = () => {
    if (!ackSaved) {
      toast.error("Confirm you saved your recovery key before continuing.");
      return;
    }
    resetUpgradeForm();
  };

  const startRegenerate = () => {
    setStep("regenerate");
    setPassphrase("");
    setPassphraseConfirm("");
    setAckSaved(false);
    setRecoveryKey(null);
    setFormError(null);
  };

  const startResetPassphrase = () => {
    setStep("reset-passphrase");
    setPassphrase("");
    setPassphraseConfirm("");
    setRecoveryKeyInput("");
    setFormError(null);
  };

  const handleResetPassphrase = async () => {
    const recovery = recoveryKeyInput.trim();
    if (!recovery) {
      setFormError("Enter your Recovery Key.");
      return;
    }
    if (passphrase.length < 8) {
      setFormError("New vault passphrase must be at least 8 characters.");
      return;
    }
    if (passphrase !== passphraseConfirm) {
      setFormError("New passphrases do not match.");
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      let envelope = bundle?.wrappedMasterKey ?? null;
      if (!envelope) {
        const refreshed = await loadBundle();
        envelope = refreshed?.wrappedMasterKey ?? null;
      }
      if (!envelope) {
        setFormError(
          "Vault envelope is missing. Retry loading encryption settings, then try again."
        );
        return;
      }

      let masterKey: CryptoKey;
      try {
        masterKey = await unlockWithRecoveryKey(envelope, recovery);
      } catch {
        setFormError(
          "That Recovery Key doesn't match this vault. Check it and try again."
        );
        return;
      }

      const rewrapped = await rewrapAfterRecovery({
        masterKey,
        newPassphrase: passphrase,
        recoveryKey: recovery,
      });

      const res = await fetch("/api/keys/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recoveryKey: recovery,
          wrappedMasterKey: rewrapped.wrappedMasterKey,
          recoveryKeyHash: rewrapped.recoveryKeyHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(
          data.error || "Could not reset the vault passphrase. Try again."
        );
        return;
      }

      setMasterKey(masterKey);
      setBundle(data as KeyBundle);
      toast.success("Vault passphrase updated using your Recovery Key.");
      resetUpgradeForm();
    } catch (error) {
      console.error(error);
      setFormError(
        error instanceof Error
          ? error.message
          : "Could not reset the vault passphrase."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateRecovery = async () => {
    if (!bundle?.wrappedMasterKey) {
      toast.error("Vault envelope missing.");
      return;
    }
    if (passphrase.length < 8) {
      toast.error("Enter your vault passphrase (at least 8 characters).");
      return;
    }
    if (passphrase !== passphraseConfirm) {
      toast.error("Passphrases do not match.");
      return;
    }

    setBusy(true);
    try {
      const masterKey = await unlockWithPassphrase(
        bundle.wrappedMasterKey,
        passphrase
      );
      const prepared = await prepareRecoveryKeyRegeneration(
        masterKey,
        passphrase
      );

      const res = await fetch("/api/keys/recovery/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wrappedMasterKey: prepared.wrappedMasterKey,
          recoveryKeyHash: prepared.recoveryKeyHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not regenerate recovery key");
      }

      setBundle(data as KeyBundle);
      setRecoveryKey(prepared.recoveryKey);
      setStep("show-recovery");
      toast.success("New recovery key generated");
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not regenerate recovery key"
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#212529] p-6 shadow-sm">
        <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading encryption settings…
        </div>
      </div>
    );
  }

  const isZk = bundle?.vaultTier === "ZERO_KNOWLEDGE";
  const standardReady =
    bundle?.vaultTier === "STANDARD" && Boolean(bundle.masterKeyBase64);
  const keysUnavailable = Boolean(loadError) || (!isZk && !standardReady);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#212529] p-6 shadow-sm">
      <div className="flex items-center gap-2">
        <Shield className="h-5 w-5 text-slate-600 dark:text-slate-400" />
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Privacy &amp; Encryption
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            How your maps, parts, and journals are protected at rest.
          </p>
        </div>
      </div>

      {keysUnavailable ? (
        <div className="mt-6 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 p-4">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Encryption keys could not be unlocked
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {loadError ||
              "Standard encryption master key is missing. Retry to auto-provision your key bundle."}
          </p>
          <button
            type="button"
            onClick={() => loadBundle()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
          >
            <Loader2 className="h-4 w-4" />
            Retry
          </button>
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {isZk ? (
                <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-500" />
              ) : (
                <Lock className="mt-0.5 h-5 w-5 text-sky-500" />
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isZk ? "Zero-Knowledge Vault" : "Standard Encryption"}
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {isZk
                    ? "Only you can unlock your data. Parts Studio holds ciphertext and wrapped keys — never your passphrase or recovery key."
                    : "Maps, parts, and journals are encrypted with keys protected by our key service. Seamless by default — no extra unlock step."}
                </p>
              </div>
            </div>
            <span
              className={`inline-flex shrink-0 items-center rounded-lg px-3 py-1 text-xs font-medium ${
                isZk
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
              }`}
            >
              {isZk ? "Zero-Knowledge" : "Standard"}
            </span>
          </div>
        </div>
      )}

      {!keysUnavailable && !isZk && step === "idle" && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your maps, parts, and journals are already encrypted in Standard mode. Opt in to
            Zero-Knowledge Vault when you want encryption keys that even Parts
            Studio cannot unwrap. You&apos;ll set a vault passphrase and receive
            a one-time Recovery Key. After that, you&apos;ll enter your vault
            passphrase whenever you reload the page or open a new tab. If you
            lose both your passphrase and Recovery Key, nobody can recover your
            encrypted data.
          </p>
          <button
            type="button"
            onClick={startUpgrade}
            className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
          >
            <KeyRound className="h-4 w-4" />
            Enable Zero-Knowledge Vault
          </button>
        </div>
      )}

      {!keysUnavailable && !isZk && step === "confirm" && (
        <div className="mt-6 space-y-4 border-t border-slate-200 dark:border-white/10 pt-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Enable Zero-Knowledge Vault
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Choose a vault passphrase. Existing encrypted rows stay as-is —
            only how your master key is protected changes.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Vault passphrase
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
                placeholder="At least 8 characters"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Confirm passphrase
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={passphraseConfirm}
                onChange={(e) => setPassphraseConfirm(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
                placeholder="Re-enter passphrase"
              />
            </label>
            {hasPassword && (
              <label className="flex flex-col gap-2 sm:col-span-2">
                <span className="text-sm font-medium text-slate-900 dark:text-white">
                  Current account password
                </span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
                  placeholder="Confirm it's you"
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleEnableZeroKnowledge}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Enabling…
                </>
              ) : (
                "Generate Recovery Key & enable"
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resetUpgradeForm}
              className="text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isZk && step === "idle" && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your Recovery Key can reset the vault passphrase if you forget it.
            Regenerate it anytime while you still know your passphrase.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={startResetPassphrase}
              className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
            >
              <KeyRound className="h-4 w-4" />
              Reset passphrase with Recovery Key
            </button>
            <button
              type="button"
              onClick={startRegenerate}
              className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
            >
              <KeyRound className="h-4 w-4" />
              Regenerate Recovery Key
            </button>
          </div>
        </div>
      )}

      {isZk && step === "reset-passphrase" && (
        <div className="mt-6 space-y-4 border-t border-slate-200 dark:border-white/10 pt-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Reset passphrase with Recovery Key
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter the Recovery Key you saved when you enabled Zero-Knowledge
            Vault, then choose a new vault passphrase.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2 sm:col-span-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Recovery Key
              </span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="PS-XXXX-..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 font-mono text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                New vault passphrase
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Confirm new passphrase
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={passphraseConfirm}
                onChange={(e) => setPassphraseConfirm(e.target.value)}
                placeholder="Re-enter passphrase"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
              />
            </label>
          </div>
          {formError && (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {formError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleResetPassphrase}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Resetting…
                </>
              ) : (
                "Reset passphrase"
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resetUpgradeForm}
              className="text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === "regenerate" && (
        <div className="mt-6 space-y-4 border-t border-slate-200 dark:border-white/10 pt-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Regenerate Recovery Key
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter your vault passphrase. The previous Recovery Key will stop
            working after you confirm.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Vault passphrase
              </span>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-white">
                Confirm passphrase
              </span>
              <input
                type="password"
                value={passphraseConfirm}
                onChange={(e) => setPassphraseConfirm(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#272b2f] text-slate-900 dark:text-white px-4 py-2 text-sm outline-none ring-2 ring-transparent transition focus:ring-2 focus:ring-sky-500/50"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleRegenerateRecovery}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating…
                </>
              ) : (
                "Generate new Recovery Key"
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resetUpgradeForm}
              className="text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === "show-recovery" && recoveryKey && (
        <div className="mt-6 space-y-4 border-t border-slate-200 dark:border-white/10 pt-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Save your Recovery Key
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            This is shown once. Store it in a password manager or download the
            .txt file. Parts Studio cannot recover it for you.
          </p>
          <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 p-4">
            <code className="block break-all font-mono text-sm text-slate-900 dark:text-amber-100">
              {recoveryKey}
            </code>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCopyRecovery}
              className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Copy
            </button>
            <button
              type="button"
              onClick={handleDownloadRecovery}
              className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#2a2e32] hover:bg-slate-50 dark:hover:bg-[#1e2125] text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium transition"
            >
              <Download className="h-4 w-4" />
              Download .txt
            </button>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={ackSaved}
              onChange={(e) => setAckSaved(e.target.checked)}
              className="mt-1"
            />
            <span>
              I have saved my Recovery Key in a safe place. I understand Parts
              Studio cannot restore my vault without it.
            </span>
          </label>
          <button
            type="button"
            onClick={finishRecoveryReveal}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2 text-sm font-medium transition hover:opacity-90"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};

export default PrivacyEncryptionSection;
