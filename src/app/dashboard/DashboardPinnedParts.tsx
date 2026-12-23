"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SquareUserRound } from "lucide-react";
import {
  isActiveBankStatus,
  listPartsBank,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";

function partImage(entry: DecryptedPartsBankEntry): string | undefined {
  return entry.image || entry.imageUrl;
}

function partRole(entry: DecryptedPartsBankEntry): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}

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

  if (!ready) return null;

  return (
    <section className="mb-12" data-dashboard-pinned-parts>
      <div className="mb-4">
        <h2 className="text-2xl font-semibold leading-none text-slate-900 dark:text-white">
          Pinned Parts
        </h2>
      </div>
      {pinned.length === 0 ? (
        <Link
          href="/parts"
          className="block rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 py-5 text-sm text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"
          data-dashboard-pinned-empty
        >
          {"Pin parts you're working with regularly to keep them close"}
        </Link>
      ) : (
        <div className="flex gap-5 overflow-x-auto overflow-y-visible px-1 py-3">
          {pinned.map((entry) => {
            const image = partImage(entry);
            return (
              <button
                key={entry.partId}
                type="button"
                onClick={() => router.push(`/parts/${entry.partId}/focus`)}
                className="flex w-[280px] shrink-0 flex-col overflow-visible rounded-[24px] bg-white p-4 text-left shadow-[0_10px_28px_rgba(15,23,42,0.13)] dark:bg-[#212529]"
                data-dashboard-pinned-card={entry.partId}
              >
                <div className="mb-3 flex h-[168px] w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-800">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <SquareUserRound className="h-12 w-12 text-slate-400" />
                  )}
                </div>
                <p className="text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                  {entry.name}
                </p>
                <p className="mt-1 text-sm capitalize text-slate-500 dark:text-slate-300">
                  {partRole(entry)}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
