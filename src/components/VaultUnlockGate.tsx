"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Loader2, Lock } from "lucide-react";
import {
  ensureVaultUnlocked,
  unlockZeroKnowledgeVault,
  type KeyBundle,
} from "@/lib/crypto/unlockVault";
import PageLoader from "@/components/PageLoader";
import { clearLocalPlaintextCanvasCache } from "@/lib/canvasAdapter/clearLocalPlaintext";

type Props = {
  children: ReactNode;
};

export default function VaultUnlockGate({ children }: Props) {
  const [status, setStatus] = useState<
    "loading" | "unlocked" | "needs-passphrase" | "error"
  >("loading");
  const [bundle, setBundle] = useState<KeyBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);

  const checkVault = useCallback(async () => {
    setStatus("loading");
    setError(null);
    const result = await ensureVaultUnlocked();
    if (result.status === "unlocked") {
      await clearLocalPlaintextCanvasCache();
      setBundle(result.bundle);
      setStatus("unlocked");
      return;
    }
    if (result.status === "needs-passphrase") {
      setBundle(result.bundle);
      setStatus("needs-passphrase");
      return;
    }
    setError(result.error);
    setStatus("error");
  }, []);

  useEffect(() => {
    void checkVault();
  }, [checkVault]);

  const onUnlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!bundle?.wrappedMasterKey || !passphrase.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await unlockZeroKnowledgeVault(bundle.wrappedMasterKey, passphrase);
      await clearLocalPlaintextCanvasCache();
      setPassphrase("");
      setStatus("unlocked");
    } catch {
      setError("That passphrase doesn't unlock this vault. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "loading") {
    return (
      <PageLoader
        title="Unlocking your vault"
        subtitle="Preparing encryption keys for this workspace."
        message="Checking encryption status..."
      />
    );
  }

  if (status === "unlocked") {
    return <>{children}</>;
  }

  if (status === "needs-passphrase") {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4">
        <form
          onSubmit={onUnlock}
          className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-2xl bg-slate-100 dark:bg-slate-800">
              <Lock className="w-5 h-5 text-slate-700 dark:text-slate-200" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Unlock your vault
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Enter your Zero-Knowledge passphrase to decrypt your maps and journals.
              </p>
            </div>
          </div>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Vault passphrase
          </label>
          <input
            type="password"
            autoFocus
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-400"
            placeholder="Passphrase"
          />

          {error && (
            <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !passphrase.trim()}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            Unlock
          </button>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Forgot your passphrase? Reset it with your Recovery Key in{" "}
            <Link
              href="/account"
              className="underline underline-offset-2 text-slate-700 dark:text-slate-200"
            >
              Account → Privacy & Encryption
            </Link>
            .
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="text-sm text-rose-600 mb-3">
          {error || "Could not unlock encryption keys."}
        </p>
        <button
          type="button"
          onClick={() => void checkVault()}
          className="rounded-full border px-4 py-2 text-sm"
        >
          Retry
        </button>
      </div>
    </div>
  );
}
