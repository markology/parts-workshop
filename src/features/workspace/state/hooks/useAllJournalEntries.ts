import { useQuery } from "@tanstack/react-query";
import { JournalEntry } from "@/features/workspace/types/Journal";
import { listAllJournalEntries } from "@/lib/journal/client";

export const useAllJournalEntries = () => {
  return useQuery({
    queryKey: ["journal", "all"],
    queryFn: async () => {
      const entries: JournalEntry[] = await listAllJournalEntries();
      return entries.sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
};
