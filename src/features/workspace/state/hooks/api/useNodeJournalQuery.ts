import { useQuery } from "@tanstack/react-query";
import { loadLatestJournalEntry } from "@/lib/journal/client";

export const useNodeJournalQuery = (nodeId: string) =>
  useQuery({
    queryKey: ["journal", "node", nodeId],
    enabled: !!nodeId,
    queryFn: async () => {
      const entry = await loadLatestJournalEntry({ nodeId });
      if (!entry) throw new Error("Failed to fetch node journal");
      return entry;
    },
    refetchOnWindowFocus: false,
  });
