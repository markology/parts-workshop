"use client";

import { useEffect } from "react";
import PartsBinder from "./PartsBinder";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function PartsBinderOverlay({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80]"
      data-parts-binder-overlay
      role="dialog"
      aria-modal="true"
      aria-label="Parts Binder"
    >
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/35 backdrop-blur-[2px]"
        aria-label="Close Parts Binder"
        onClick={onClose}
      />
      <div
        className="relative z-10 flex h-full flex-col overflow-hidden"
        style={{ background: "var(--ps-bg)", color: "var(--ps-ink)" }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div
            className="mx-auto w-full"
            style={{ maxWidth: 1040, padding: "24px 24px 110px" }}
          >
            <PartsBinder variant="overlay" onClose={onClose} />
          </div>
        </div>
      </div>
    </div>
  );
}
