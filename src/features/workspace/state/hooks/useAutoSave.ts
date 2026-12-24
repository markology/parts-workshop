"use client";

import { useEffect, useState } from "react";
import { useSaveMap } from "./useSaveMap";
import { useWorkingStore } from "../stores/useWorkingStore";
import { useThemeContext } from "@/state/context/ThemeContext";
import {
  isWorkingMapDirty,
  saveWorkingMap,
} from "../lib/mapSaveCoordinator";

export const useAutoSave = () => {
  const saveMap = useSaveMap();
  const { activeTheme } = useThemeContext();

  const [isSaving, setIsSaving] = useState(false);
  const [saveCheck, setSaveCheck] = useState(false);

  const saveIfDirty = () => {
    const { mapId } = useWorkingStore.getState();
    if (!isWorkingMapDirty(mapId, activeTheme)) return;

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

  // Autosave every 30 seconds
  useEffect(() => {
    const interval = setInterval(saveIfDirty, 30000);
    return () => clearInterval(interval);
  }, []);

  // Save on tab close — encrypt first, then keepalive fetch (never plaintext beacon).
  useEffect(() => {
    const handleBeforeUnload = () => {
      const { mapId } = useWorkingStore.getState();
      if (!isWorkingMapDirty(mapId, activeTheme)) return;
      void saveWorkingMap(mapId, activeTheme);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [activeTheme]);

  return {
    saveNow: saveIfDirty,
    isSaving,
    saveCheck,
  };
};
