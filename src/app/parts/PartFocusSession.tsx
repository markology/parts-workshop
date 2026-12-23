"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  createWorkspaceFromBankParts,
  isActiveBankStatus,
  listPartsBank,
  updatePartsBankLivingProfile,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import { IMPRESSION_BUCKETS, type ImpressionBucket } from "@/lib/partsBank/types";
import "./partsCards.css";

type ImpressionItem = {
  id: string;
  type: string;
  data: { label: string };
};

const BUCKET_LABELS: Record<ImpressionBucket, string> = {
  Emotions: "Emotions",
  Thoughts: "Thoughts",
  Sensations: "Sensations",
  Behaviors: "Behaviors",
  Others: "Others",
};

function asImpressions(value: unknown): ImpressionItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "string") {
        return {
          id: `imp-${index}`,
          type: "other",
          data: { label: item },
        };
      }
      if (item && typeof item === "object") {
        const record = item as {
          id?: string;
          type?: string;
          data?: { label?: string };
          label?: string;
        };
        const label = record.data?.label || record.label || "";
        if (!label) return null;
        return {
          id: record.id || `imp-${index}`,
          type: record.type || "other",
          data: { label },
        };
      }
      return null;
    })
    .filter((item): item is ImpressionItem => Boolean(item));
}

function listText(value: string[] | undefined): string {
  return (value ?? []).join("\n");
}

function parseList(value: string): string[] {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function PartFocusSession({ partId }: { partId: string }) {
  const router = useRouter();
  const [entry, setEntry] = useState<DecryptedPartsBankEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scratchpad, setScratchpad] = useState("");
  const [needs, setNeeds] = useState("");
  const [fears, setFears] = useState("");
  const [insights, setInsights] = useState("");
  const [impressions, setImpressions] = useState<
    Record<ImpressionBucket, ImpressionItem[]>
  >({
    Emotions: [],
    Thoughts: [],
    Sensations: [],
    Behaviors: [],
    Others: [],
  });
  const [drafts, setDrafts] = useState<Record<ImpressionBucket, string>>({
    Emotions: "",
    Thoughts: "",
    Sensations: "",
    Behaviors: "",
    Others: "",
  });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const entries = await listPartsBank();
      const next = entries.find((item) => item.partId === partId) ?? null;
      if (!next) {
        setError("This part is not in the Parts Bank.");
        setEntry(null);
        return;
      }
      setEntry(next);
      setName(next.name);
      setScratchpad(next.scratchpad || "");
      setNeeds(listText(next.needs));
      setFears(listText(next.fears));
      setInsights(listText(next.insights));
      setImpressions({
        Emotions: asImpressions(next.Emotions),
        Thoughts: asImpressions(next.Thoughts),
        Sensations: asImpressions(next.Sensations),
        Behaviors: asImpressions(next.Behaviors),
        Others: asImpressions(next.Others),
      });
      setReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Focus Session");
    } finally {
      setLoading(false);
    }
  }, [partId]);

  useEffect(() => {
    void load();
  }, [load]);

  const payload = useMemo(
    () => ({
      name,
      scratchpad,
      needs: parseList(needs),
      fears: parseList(fears),
      insights: parseList(insights),
      Emotions: impressions.Emotions,
      Thoughts: impressions.Thoughts,
      Sensations: impressions.Sensations,
      Behaviors: impressions.Behaviors,
      Others: impressions.Others,
    }),
    [fears, impressions, insights, name, needs, scratchpad]
  );

  useEffect(() => {
    if (!ready || !entry || !isActiveBankStatus(entry.status)) return;
    const timer = window.setTimeout(() => {
      setSaveState("saving");
      void updatePartsBankLivingProfile(partId, payload)
        .then(() => setSaveState("saved"))
        .catch((err) => {
          setSaveState("idle");
          toast.error(
            err instanceof Error ? err.message : "Could not save Focus Session"
          );
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [entry, partId, payload, ready]);

  const addImpression = (bucket: ImpressionBucket) => {
    const label = drafts[bucket].trim();
    if (!label) return;
    setImpressions((prev) => ({
      ...prev,
      [bucket]: [
        ...prev[bucket],
        {
          id: `focus-${bucket}-${Date.now()}`,
          type: bucket.slice(0, -1).toLowerCase(),
          data: { label },
        },
      ],
    }));
    setDrafts((prev) => ({ ...prev, [bucket]: "" }));
  };

  const startWorkspace = async () => {
    try {
      const created = await createWorkspaceFromBankParts([partId], "full");
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create workspace"
      );
    }
  };

  if (loading) {
    return (
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Opening Focus Session…
      </p>
    );
  }

  if (error || !entry) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error || "Part not found."}</p>
        <Link href="/parts" className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Back to Parts
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-parts-focus-session>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/parts"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 dark:border-white/10 dark:bg-[#212529] dark:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Parts
        </Link>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {saveState === "saving"
            ? "Saving…"
            : saveState === "saved"
              ? "Saved"
              : "Edits save automatically"}
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Open Focus Session
        </p>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="mt-2 w-full bg-transparent text-3xl font-semibold text-slate-900 outline-none dark:text-white"
        />
      </div>

      {!isActiveBankStatus(entry.status) && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          This part is archived. Restore it from Archived to keep editing.
        </p>
      )}

      <label className="block space-y-2">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">About this part</span>
        <textarea
          value={scratchpad}
          onChange={(event) => setScratchpad(event.target.value)}
          rows={5}
          className="ps-field w-full rounded-2xl px-3 py-2 text-sm"
        />
      </label>

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Needs</span>
          <textarea
            value={needs}
            onChange={(event) => setNeeds(event.target.value)}
            rows={5}
            placeholder="One per line"
            className="ps-field w-full rounded-2xl px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Fears</span>
          <textarea
            value={fears}
            onChange={(event) => setFears(event.target.value)}
            rows={5}
            placeholder="One per line"
            className="ps-field w-full rounded-2xl px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Insights</span>
          <textarea
            value={insights}
            onChange={(event) => setInsights(event.target.value)}
            rows={5}
            placeholder="One per line"
            className="ps-field w-full rounded-2xl px-3 py-2 text-sm"
          />
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {IMPRESSION_BUCKETS.map((bucket) => (
          <div
            key={bucket}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#212529]"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {BUCKET_LABELS[bucket]}
            </h2>
            <ul className="mt-2 space-y-1">
              {impressions[bucket].map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-sm text-slate-700 dark:text-slate-200"
                >
                  <span>{item.data.label}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setImpressions((prev) => ({
                        ...prev,
                        [bucket]: prev[bucket].filter((row) => row.id !== item.id),
                      }))
                    }
                    className="text-xs text-slate-400 dark:text-slate-500"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex gap-2">
              <input
                value={drafts[bucket]}
                onChange={(event) =>
                  setDrafts((prev) => ({ ...prev, [bucket]: event.target.value }))
                }
                placeholder={`Add ${BUCKET_LABELS[bucket].toLowerCase()}`}
                className="ps-field w-full rounded-full px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={() => addImpression(bucket)}
                className="rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
              >
                Add
              </button>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => void startWorkspace()}
        className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-slate-900"
      >
        Create Workspace (1) →
      </button>
    </div>
  );
}
