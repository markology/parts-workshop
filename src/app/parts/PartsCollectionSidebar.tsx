"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Map, Pin, Play } from "lucide-react";
import ToolTipWrapper from "@/components/ToolTipWrapper";
import { listCanvasMaps } from "@/lib/canvasAdapter/client";
import {
  PartsBankVaultLockedError,
  setPartsBankPinned,
  type DecryptedPartsBankEntry,
} from "@/lib/partsBank";
import { toast } from "react-hot-toast";

type WorkspaceRow = { id: string; title: string };

type SharedProps = {
  entry: DecryptedPartsBankEntry;
  archived: boolean;
  busy: boolean;
  onChanged: () => Promise<void> | void;
  onRestore: () => void;
  onDelete: () => void;
};

type SidebarProps = SharedProps & {
  onNewWorkspace: () => void;
};

export function PartsCollectionTopActions({
  entry,
  archived,
  busy,
  onChanged,
}: Pick<SharedProps, "entry" | "archived" | "busy" | "onChanged">) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  if (archived) return null;

  const pinLabel = entry.pinned ? "Pinned to dashboard" : "Pin to dashboard";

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
      className="flex flex-col gap-2 px-3 pb-3 pt-3 max-[799px]:flex-row max-[799px]:items-center"
      data-parts-collection-top-actions
    >
      <ToolTipWrapper message={pinLabel}>
        <button
          type="button"
          disabled={pending || busy}
          onClick={() => void togglePin()}
          className={`parts-pin-button flex shrink-0 items-center justify-center rounded-full ${
            entry.pinned ? "is-on" : ""
          }`}
          aria-label={pinLabel}
          aria-pressed={entry.pinned}
          title={pinLabel}
          data-parts-pin-toggle
          data-parts-pin-button
        >
          <Pin className="h-4 w-4" fill={entry.pinned ? "currentColor" : "none"} />
        </button>
      </ToolTipWrapper>
      <button
        type="button"
        onClick={() => router.push(`/parts/${entry.partId}/focus`)}
        className="parts-focus-button flex w-full items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold text-white max-[799px]:flex-1"
        data-parts-start-focus
      >
        <Play className="h-4 w-4 shrink-0" />
        <span>Start focus session</span>
      </button>
    </div>
  );
}

export default function PartsCollectionSidebar({
  entry,
  archived,
  busy,
  onRestore,
  onDelete,
  onNewWorkspace,
}: SidebarProps) {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceRow[]>([]);
  const [locked, setLocked] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
          className="h-10 rounded-xl text-sm font-medium max-[799px]:min-h-[44px]"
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
          className="h-10 rounded-xl text-sm font-medium text-rose-600 max-[799px]:min-h-[44px]"
          style={{ border: "1px solid var(--theme-border)" }}
          data-parts-delete={entry.partId}
        >
          Permanently delete
        </button>
      </div>
    );
  }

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
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1 flex shrink-0 items-center justify-between gap-2 px-1">
          <p
            className="min-w-0 text-xs font-semibold uppercase tracking-wide"
            style={{ color: "var(--theme-text-muted)" }}
          >
            In these workspaces
          </p>
          <button
            type="button"
            onClick={onNewWorkspace}
            className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold max-[799px]:min-h-[44px] max-[799px]:px-3"
            style={{ color: "var(--theme-text-secondary)" }}
            data-parts-new-workspace
          >
            New
          </button>
        </div>
        {!locked && !loadError ? (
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
        ) : null}
      </div>
    </div>
  );
}
