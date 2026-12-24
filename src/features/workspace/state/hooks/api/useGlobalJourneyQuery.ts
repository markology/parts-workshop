import { useQuery } from "@tanstack/react-query";
import { loadLatestJournalEntry } from "@/lib/journal/client";

export const useGlobalJournalQuery = () =>
  useQuery({
    queryKey: ["journal", "global"],
    queryFn: async () => {
      return loadLatestJournalEntry({});
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
