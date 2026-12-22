"use client";

import { useEffect, useRef, useState } from "react";
import { useSaveMap } from "./useSaveMap";
import { useWorkingStore } from "../stores/useWorkingStore";
import { saveCanvasMap } from "@/lib/canvasAdapter/client";

export const useAutoSave = () => {
  const saveMap = useSaveMap();
  const lastSavedState = useRef<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveCheck, setSaveCheck] = useState(false);

  const getCurrentSnapshot = () => {
    const { nodes, edges, sidebarImpressions, journalEntries } =
      useWorkingStore.getState();
    return JSON.stringify({ nodes, edges, sidebarImpressions, journalEntries });
  };

  const isDirty = () => {
    const current = getCurrentSnapshot();
    return current !== lastSavedState.current;
  };

  const saveIfDirty = () => {
    if (!isDirty()) return;

    setIsSaving(true);
    saveMap.mutate(undefined, {
      onSuccess: () => {
        lastSavedState.current = getCurrentSnapshot();
        setIsSaving(false);
        setSaveCheck(true);
        setTimeout(() => setSaveCheck(false), 1000);
      },
      onError: () => {
        setIsSaving(false);
      },
    });
  };

  // Autosave every 30 seconds
  useEffect(() => {
    const interval = setInterval(saveIfDirty, 30000);
    return () => clearInterval(interval);
  }, []);

  // Save on tab close — encrypt first, then keepalive fetch (never plaintext beacon).
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!isDirty()) return;
      const { mapId, nodes, edges, sidebarImpressions, workspaceBgColor } =
        useWorkingStore.getState();
      void saveCanvasMap(mapId, {
        title: "",
        nodes: nodes as never,
        edges: edges as never,
        sidebarImpressions,
        workspaceBgColor,
      }).then((saved) => {
        if (Array.isArray(saved.nodes)) {
          useWorkingStore.getState().setState({
            nodes: saved.nodes as never,
          });
        }
      });
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  return {
    saveNow: saveIfDirty,
    isSaving,
    saveCheck,
  };
};
