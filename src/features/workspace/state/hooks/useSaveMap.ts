import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useWorkingStore } from "../stores/useWorkingStore";
import { useThemeContext } from "@/state/context/ThemeContext";
import { saveCanvasMap } from "@/lib/canvasAdapter/client";

export const useSaveMap = () => {
  const queryClient = useQueryClient();
  const { activeTheme } = useThemeContext();

  return useMutation({
    mutationFn: async () => {
      const { mapId, nodes, edges, sidebarImpressions, workspaceBgColor } =
        useWorkingStore.getState();

      return saveCanvasMap(mapId, {
        title: "",
        nodes: nodes as never,
        edges: edges as never,
        sidebarImpressions,
        workspaceBgColor,
        activeTheme,
      });
    },

    onSuccess: (data) => {
      const previous = queryClient.getQueryData(["map", data.id]) as
        | Record<string, unknown>
        | undefined;
      queryClient.setQueryData(["map", data.id], {
        ...previous,
        ...data,
      });
      if (Array.isArray(data.nodes)) {
        useWorkingStore.getState().setState({
          nodes: data.nodes as never,
        });
      }
    },
  });
};
