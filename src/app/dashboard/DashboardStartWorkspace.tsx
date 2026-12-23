"use client";

import { useRouter } from "next/navigation";

type Props = {
  open: boolean;
  onClose: () => void;
  onFresh: () => Promise<void> | void;
};

export default function DashboardStartWorkspace({
  open,
  onClose,
  onFresh,
}: Props) {
  const router = useRouter();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Close start workspace"
        onClick={onClose}
      />
      <div
        className="relative w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-950 p-5 shadow-2xl"
        data-start-workspace-chooser
      >
        <div className="space-y-4">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            New Workspace
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Start with parts you already know, or begin with a blank workspace.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              router.push("/parts?new=1");
            }}
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900"
            data-start-from-parts-bank
          >
            <p className="font-semibold text-slate-900 dark:text-white">
              Start with existing parts
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Pick one or more parts and place them on a new workspace.
            </p>
          </button>
          <button
            type="button"
            onClick={() => void onFresh()}
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900"
          >
            <p className="font-semibold text-slate-900 dark:text-white">
              Start blank workspace
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Open an empty workspace and add parts as you go.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
