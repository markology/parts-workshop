"use client";

import { useEffect } from "react";
import { useThemeContext } from "@/state/context/ThemeContext";
import PartsBinder from "./PartsBinder";
import "./partsNodes.css";
import "@xyflow/react/dist/style.css";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function PartsBinderOverlay({ open, onClose }: Props) {
  const { isDark, activeTheme } = useThemeContext();
  const themeClass =
    activeTheme === "cherry" && isDark ? "theme-cherry" : isDark ? "theme-dark" : "theme-light";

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
      <div className={`parts-nodes-page parts-nodes-dots ${themeClass} relative z-10 flex h-full flex-col overflow-hidden`}>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div
            className="mx-auto w-full"
            style={{ maxWidth: 1840, padding: "24px 16px 80px" }}
          >
            <PartsBinder variant="overlay" onClose={onClose} />
          </div>
        </div>
      </div>
    </div>
  );
}
