import { JournalEntry } from "@/features/workspace/types/Journal";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteJournalEntry as deleteEncryptedJournalEntry } from "@/lib/journal/client";

export const useDeleteJournalEntry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      entryId,
      nodeId,
    }: {
      entryId?: string;
      nodeId?: string | null;
    }) => {
      await deleteEncryptedJournalEntry({ entryId, nodeId });
    },
    onSuccess: (_, variables) => {
      queryClient.setQueryData(
        ["journal", "all"],
        (prev: JournalEntry[] = []) => {
          if (variables?.entryId) {
            return prev.filter((entry) => entry.id !== variables.entryId);
          }

          if (variables?.nodeId) {
            return prev.filter((entry) => entry.nodeId !== variables.nodeId);
          }

          return prev;
        }
      );

      if (variables?.nodeId) {
        queryClient.removeQueries({
          queryKey: ["journal", variables.nodeId],
        });
      }
    },
  });
};
