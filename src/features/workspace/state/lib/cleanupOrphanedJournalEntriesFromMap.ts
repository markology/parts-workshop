/**
 * Deletes journal entries whose nodeId does not exist in the current map.
 *
 * @param currentNodeIds - An array of node IDs currently in the loaded map.
 */
import {
  deleteJournalEntries,
  listAllJournalEntries,
} from "@/lib/journal/client";

export async function cleanupOrphanedJournalEntriesFromMap(
  currentNodeIds: string[]
) {
  try {
    const allEntries = await listAllJournalEntries();

    const nodeIdSet = new Set(currentNodeIds);

    const orphanedIds = allEntries
      .filter((entry) => entry.nodeId && !nodeIdSet.has(entry.nodeId))
      .map((entry) => entry.id);

    if (orphanedIds.length === 0) {
      console.log("✅ No orphaned journal entries found.");
      return;
    }

    const deleted = await deleteJournalEntries(orphanedIds);
    console.log(`🧹 Cleaned up ${deleted} orphaned journal entries.`);
  } catch (error) {
    console.error("❌ Orphan cleanup failed:", error);
  }
}
