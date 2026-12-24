import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveJournalEntry } from "@/lib/journal/client";

type SaveJournalInput =
  | { type: "global"; content: string }
  | { type: "node"; nodeId: string; content: string };

export const useSaveJournalMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: SaveJournalInput) => {
      if (input.type === "global") {
        return saveJournalEntry({
          content: input.content,
          contentJson: input.content,
          contentText: input.content,
          createNewVersion: true,
        });
      }
      return saveJournalEntry({
        nodeId: input.nodeId,
        content: input.content,
        contentJson: input.content,
        contentText: input.content,
        createNewVersion: true,
      });
    },
    onSuccess: (_data, variables) => {
      if (variables.type === "global") {
        queryClient.setQueryData(["journal", "global"], _data);
      } else {
        queryClient.setQueryData(["journal", "node", variables.nodeId], _data);
      }
    },
    onError: (err) => {
      console.error("Failed to save journal:", err);
    },
  });
};
