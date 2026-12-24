"use client";

import { useEffect, useRef } from "react";
import { useThemeContext } from "@/state/context/ThemeContext";
import { useWorkingStore } from "../stores/useWorkingStore";
import {
  noteWorkingMapState,
  rememberLoadedMap,
  saveLeavingMap,
} from "../lib/mapSaveCoordinator";

export function useSaveMapOnLeave(mapId: string): void {
  const { activeTheme } = useThemeContext();
  const activeThemeRef = useRef(activeTheme);
  activeThemeRef.current = activeTheme;

  useEffect(() => {
    let remembered = false;

    const rememberIfReady = () => {
      if (remembered) return;
      const state = useWorkingStore.getState();
      if (state.hydrated && state.mapId === mapId) {
        rememberLoadedMap(mapId, activeThemeRef.current);
        remembered = true;
      }
    };

    rememberIfReady();
    const unsubscribe = useWorkingStore.subscribe(() => {
      rememberIfReady();
      noteWorkingMapState(mapId, activeThemeRef.current);
    });

    return () => {
      unsubscribe();
      void saveLeavingMap(mapId, activeThemeRef.current);
    };
  }, [mapId]);
}
