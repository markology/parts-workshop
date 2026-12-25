import { JournalEntry, JournalType } from "@/features/workspace/types/Journal";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveJournalEntry as saveEncryptedJournalEntry } from "@/lib/journal/client";
import { useWorkingStore } from "@/features/workspace/state/stores/useWorkingStore";

export const useSaveJournalEntry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      nodeId,
      contentJson,
      contentText,
      title,
      entryId,
      createNewVersion,
      speakers,
      journalType,
    }: {
      nodeId?: string;
      contentJson: string; // Lexical JSON string
      contentText?: string; // Plain text (optional, computed if missing)
      title?: string;
      entryId?: string;
      createNewVersion?: boolean;
      speakers?: string[];
      journalType?: JournalType;
    }) => {
      const result = await saveEncryptedJournalEntry({
        nodeId,
        contentJson,
        contentText,
        title,
        entryId,
        createNewVersion,
        speakers,
        journalType,
        mapId: nodeId ? useWorkingStore.getState().mapId || undefined : undefined,
      });

      if (!result || !result.id) {
        throw new Error("Server returned invalid response");
      }

      return result;
    },
    onSuccess: (newEntry) => {
      queryClient.setQueryData(
        ["journal", "all"],
        (prev: JournalEntry[] = []) => {
          const existingIndex = prev.findIndex((e) => e.id === newEntry.id);
          let nextEntries: JournalEntry[];

          if (existingIndex >= 0) {
            nextEntries = [...prev];
            nextEntries[existingIndex] = {
              ...nextEntries[existingIndex],
              ...newEntry,
            };
          } else {
            nextEntries = [...prev, newEntry];
          }

          return nextEntries.sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() -
              new Date(a.updatedAt).getTime()
          );
        }
      );
    },
  });
};
