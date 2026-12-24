import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useWorkingStore } from "../stores/useWorkingStore";
import { useThemeContext } from "@/state/context/ThemeContext";
import { saveWorkingMap } from "../lib/mapSaveCoordinator";

export const useSaveMap = () => {
  const queryClient = useQueryClient();
  const { activeTheme } = useThemeContext();

  return useMutation({
    mutationFn: async () => {
      const { mapId } = useWorkingStore.getState();
      const saved = await saveWorkingMap(mapId, activeTheme);
      if (!saved) {
        throw new Error("Cannot save this map");
      }
      return saved;
    },

    onSuccess: (data) => {
      const previous = queryClient.getQueryData(["map", data.id]) as
        | Record<string, unknown>
        | undefined;
      queryClient.setQueryData(["map", data.id], {
        ...previous,
        ...data,
      });
    },
  });
};
