"use client";

import { useEffect, useRef, useState } from "react";
import { useSaveMap } from "./useSaveMap";
import { useWorkingStore } from "../stores/useWorkingStore";
import { useThemeContext } from "@/state/context/ThemeContext";
import {
  captureWorkingSnapshot,
  fingerprintMapSnapshot,
  flushExitSave,
  isWorkingMapDirty,
  prepareExitSave,
  saveWorkingMap,
} from "../lib/mapSaveCoordinator";
import { subscribeLiveCanvas } from "../lib/liveCanvas";

const QUIET_SAVE_MS = 1500;
const EXIT_PREPARE_MS = 0;


function canvasIsBusy(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(".react-flow__node.dragging") ||
      document.querySelector(".react-flow__pane.dragging")
  );
}

export const useAutoSave = () => {
  const saveMap = useSaveMap();
  const { activeTheme } = useThemeContext();
  const activeThemeRef = useRef(activeTheme);
  activeThemeRef.current = activeTheme;

  const [isSaving, setIsSaving] = useState(false);
  const [saveCheck, setSaveCheck] = useState(false);

  const saveIfDirty = () => {
    const { mapId } = useWorkingStore.getState();
    if (!isWorkingMapDirty(mapId, activeThemeRef.current)) return;

    setIsSaving(true);
    saveMap.mutate(undefined, {
      onSuccess: () => {
        setIsSaving(false);
        setSaveCheck(true);
        setTimeout(() => setSaveCheck(false), 1000);
      },
      onError: () => {
        setIsSaving(false);
      },
    });
  };

  // Autosave every 30 seconds, as a backstop behind the quiet save.
  useEffect(() => {
    const interval = setInterval(saveIfDirty, 30000);
    return () => clearInterval(interval);
  }, []);

  // Save after a short quiet spell, and keep an encrypted exit copy ready.
  useEffect(() => {
    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    let prepareTimer: ReturnType<typeof setTimeout> | null = null;
    let pointerDown = false;

    const schedule = () => {
      const { mapId } = useWorkingStore.getState();
      if (!mapId || !isWorkingMapDirty(mapId, activeThemeRef.current)) return;

      if (prepareTimer) clearTimeout(prepareTimer);
      const prepare = () => {
        const current = useWorkingStore.getState().mapId;
        if (current) void prepareExitSave(current, activeThemeRef.current);
      };
      if (EXIT_PREPARE_MS === 0) prepare();
      else {
        prepareTimer = setTimeout(prepare, EXIT_PREPARE_MS);
      }

      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = setTimeout(() => {
        if (pointerDown || canvasIsBusy()) {
          schedule();
          return;
        }
        const current = useWorkingStore.getState().mapId;
        if (!current || !isWorkingMapDirty(current, activeThemeRef.current)) {
          return;
        }
        void saveWorkingMap(current, activeThemeRef.current);
      }, QUIET_SAVE_MS);
    };

    const unsubscribe = useWorkingStore.subscribe(() => {
      schedule();
    });
    const unsubscribeLive = subscribeLiveCanvas(() => {
      schedule();
    });

    const onPointerDown = () => {
      pointerDown = true;
    };
    const onPointerUp = () => {
      pointerDown = false;
      schedule();
    };
    let seenFingerprint = "";
    const poll = window.setInterval(() => {
      const { mapId } = useWorkingStore.getState();
      if (!mapId) return;
      const fingerprint = fingerprintMapSnapshot(
        captureWorkingSnapshot(mapId, activeThemeRef.current)
      );
      if (fingerprint === seenFingerprint) return;
      seenFingerprint = fingerprint;
      schedule();
    }, 100);

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    return () => {
      unsubscribe();
      unsubscribeLive();
      window.clearInterval(poll);
      if (quietTimer) clearTimeout(quietTimer);
      if (prepareTimer) clearTimeout(prepareTimer);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  // Tab close, refresh, a new URL, and a hidden page. No leave-site prompt.
  // The PUT uses keepalive only when the encrypted body fits under 64 KiB.
  useEffect(() => {
    const flush = () => {
      const { mapId } = useWorkingStore.getState();
      if (!mapId) return;
      void flushExitSave(mapId, activeThemeRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return {
    saveNow: saveIfDirty,
    isSaving,
    saveCheck,
  };
};
