"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Map, Pin, Play, Plus } from "lucide-react";
import { listCanvasMaps } from "@/lib/canvasAdapter/client";
import {
  createWorkspaceFromBankParts,
  PartsBankVaultLockedError,
  setPartsBankPinned,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import { toast } from "react-hot-toast";

type WorkspaceRow = { id: string; title: string };

type Props = {
  entry: DecryptedPartsBankEntry;
  archived: boolean;
  busy: boolean;
  onChanged: () => Promise<void> | void;
  onRestore: () => void;
  onDelete: () => void;
};

export default function PartsCollectionSidebar({
  entry,
  archived,
  busy,
  onChanged,
  onRestore,
  onDelete,
}: Props) {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceRow[]>([]);
  const [locked, setLocked] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLocked(false);
    setLoadError(null);
    if (archived || entry.mapIds.length === 0) {
      setWorkspaces([]);
      return;
    }
    void listCanvasMaps()
      .then((maps) => {
        if (cancelled) return;
        const wanted = new Set(entry.mapIds);
        setWorkspaces(
          maps
            .filter((map) => wanted.has(map.id))
            .map((map) => ({ id: map.id, title: map.title || "Untitled workspace" }))
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setWorkspaces([]);
        if (err instanceof PartsBankVaultLockedError || err?.name === "VaultLockedError") {
          setLocked(true);
          return;
        }
        setLoadError("Could not load workspaces.");
      });
    return () => {
      cancelled = true;
    };
  }, [archived, entry.mapIds, entry.partId]);

  if (archived) {
    return (
      <div className="flex flex-col gap-2 px-4 pb-4" data-parts-collection-actions>
        <button
          type="button"
          disabled={busy}
          onClick={onRestore}
          className="h-10 rounded-xl text-sm font-medium"
          style={{
            border: "1px solid var(--theme-border)",
            color: "var(--theme-text-primary)",
          }}
          data-parts-restore={entry.partId}
        >
          Restore
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="h-10 rounded-xl text-sm font-medium text-rose-600"
          style={{ border: "1px solid var(--theme-border)" }}
          data-parts-delete={entry.partId}
        >
          Permanently delete
        </button>
      </div>
    );
  }

  const startWorkspace = async () => {
    setPending(true);
    try {
      const created = await createWorkspaceFromBankParts([entry.partId], "full");
      router.push(`/workspace/${created.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create workspace"
      );
    } finally {
      setPending(false);
    }
  };

  const togglePin = async () => {
    setPending(true);
    try {
      await setPartsBankPinned(entry.partId, !entry.pinned);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update pin");
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-2 px-3 pb-3 pt-2"
      data-parts-collection-actions
    >
      {locked ? (
        <p className="text-sm" style={{ color: "var(--theme-text-muted)" }}>
          Unlock your vault to see workspace names.
        </p>
      ) : null}
      {loadError ? (
        <p className="text-sm text-rose-500">{loadError}</p>
      ) : null}
      {!locked && !loadError && workspaces.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <p
            className="mb-1 shrink-0 px-1 text-xs font-semibold uppercase tracking-wide"
            style={{ color: "var(--theme-text-muted)" }}
          >
            In these workspaces
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto" data-parts-workspace-list>
            {workspaces.map((workspace) => (
              <button
                key={workspace.id}
                type="button"
                onClick={() => router.push(`/workspace/${workspace.id}`)}
                className="flex min-h-[36px] w-full items-center gap-2 rounded-xl px-2 text-left text-sm font-medium max-[799px]:min-h-[44px]"
                style={{ color: "var(--theme-text-primary)" }}
                data-parts-workspace={workspace.id}
              >
                <Map className="h-4 w-4 shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 truncate">{workspace.title}</span>
                <ChevronRight className="h-4 w-4 shrink-0 opacity-60" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => void startWorkspace()}
        className="flex min-h-[36px] w-full shrink-0 items-center gap-2 rounded-xl px-2 text-left text-sm font-medium max-[799px]:min-h-[44px]"
        style={{ color: "var(--theme-text-secondary)" }}
        data-parts-new-workspace
      >
        <Plus className="h-[18px] w-[18px] shrink-0" />
        <span>New workspace with this part</span>
      </button>
      <button
        type="button"
        onClick={() => router.push(`/parts/${entry.partId}/focus`)}
        className="parts-focus-button flex w-full shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white"
        data-parts-start-focus
      >
        <Play className="h-4 w-4" />
        Start focus session
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => void togglePin()}
        className="flex shrink-0 items-center gap-2 text-left text-sm font-medium max-[799px]:min-h-[44px]"
        style={{ color: "var(--theme-text-secondary)" }}
        aria-pressed={entry.pinned}
        data-parts-pin-toggle
      >
        <span
          className={`parts-pin-button flex shrink-0 items-center justify-center rounded-full ${
            entry.pinned ? "is-on" : ""
          }`}
          data-parts-pin-button
        >
          <Pin className="h-4 w-4" fill={entry.pinned ? "currentColor" : "none"} />
        </span>
        <span>{entry.pinned ? "Pinned to dashboard" : "Pin to dashboard"}</span>
      </button>
    </div>
  );
}
