"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import PartMoodCard from "@/app/parts/PartMoodCard";
import {
  createWorkspaceFromBankParts,
  isActiveBankStatus,
  listPartsBank,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";

export default function DashboardPinnedParts() {
  const router = useRouter();
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void listPartsBank()
      .then((next) =>
        setEntries(
          next.filter(
            (entry) => entry.pinned && isActiveBankStatus(entry.status)
          )
        )
      )
      .catch(() => setEntries([]))
      .finally(() => setReady(true));
  }, []);

  const pinned = entries.slice(0, 6);

  const startWorkspace = async (partId: string) => {
    try {
      const created = await createWorkspaceFromBankParts([partId], "full");
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create workspace"
      );
    }
  };

  if (!ready) return null;

  return (
    <section className="mb-12" data-dashboard-pinned-parts>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-2xl font-semibold leading-none text-slate-900 dark:text-white">
          Pinned Parts
        </h2>
        <Link
          href="/parts"
          className="text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          Parts
        </Link>
      </div>
      {pinned.length === 0 ? (
        <Link
          href="/parts"
          className="block rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 py-5 text-sm text-slate-600"
          data-dashboard-pinned-empty
        >
          {"Pin parts you're working with regularly to keep them close"}
        </Link>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {pinned.map((entry) => (
            <div key={entry.partId} className="flex flex-col gap-2">
              <PartMoodCard
                entry={entry}
                compact
                showActions={false}
                onOpen={() => router.push(`/parts/${entry.partId}/focus`)}
              />
              <button
                type="button"
                onClick={() => void startWorkspace(entry.partId)}
                className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
              >
                + Workspace
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
