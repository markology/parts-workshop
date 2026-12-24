import { useQuery } from "@tanstack/react-query";
import { loadLatestJournalEntry } from "@/lib/journal/client";

export const useJournalEntry = (nodeId?: string) => {
  return useQuery({
    queryKey: ["journal", nodeId ?? "global"],
    queryFn: async () => {
      const entry = await loadLatestJournalEntry({ nodeId });
      if (!entry) throw new Error("Failed to load journal entry");
      return entry;
    },
  });
};
