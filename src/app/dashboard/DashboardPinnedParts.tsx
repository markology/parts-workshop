"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  isActiveBankStatus,
  listPartsBank,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import PartsNodeGrid from "@/app/parts/PartsNodeGrid";
import PartsThemeScope from "@/app/parts/PartsThemeScope";
import "@/app/parts/partsNodes.css";
import "@xyflow/react/dist/style.css";

export default function DashboardPinnedParts() {
  const [entries, setEntries] = useState<DecryptedPartsBankEntry[]>([]);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await listPartsBank();
      setEntries(
        next.filter(
          (entry) => entry.pinned && isActiveBankStatus(entry.status)
        )
      );
    } catch {
      setEntries([]);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!ready) return null;

  return (
    <section className="mb-12" data-dashboard-pinned-parts>
      <div className="mb-4">
        <h2 className="text-2xl font-semibold leading-none text-slate-900 dark:text-white">
          Pinned Parts
        </h2>
      </div>
      {entries.length === 0 ? (
        <Link
          href="/parts"
          className="block rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 py-5 text-sm text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"
          data-dashboard-pinned-empty
        >
          {"Pin parts you're working with regularly to keep them close"}
        </Link>
      ) : (
        <PartsThemeScope>
          <PartsNodeGrid
            entries={entries}
            archived={false}
            onChanged={refresh}
            pinnedList
          />
        </PartsThemeScope>
      )}
    </section>
  );
}
