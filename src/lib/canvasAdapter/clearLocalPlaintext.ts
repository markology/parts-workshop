/**
 * Remove leftover plaintext canvas caches from earlier app versions.
 * Theme, tutorial, and other non-content UI preferences are left untouched.
 */
const PLAINTEXT_CONTENT_KEYS = [
  "working-map-temp",
  "maps",
  "parts",
  "nodes",
  "edges",
  "impressions",
  "journalEntries",
];

export async function clearLocalPlaintextCanvasCache(): Promise<void> {
  if (typeof window === "undefined") return;

  for (const key of PLAINTEXT_CONTENT_KEYS) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage access failures (private mode, etc.)
    }
  }

  try {
    const { del } = await import("idb-keyval");
    await del("working-map-temp");
  } catch {
    // IndexedDB may be unavailable; nothing to clear.
  }
}
