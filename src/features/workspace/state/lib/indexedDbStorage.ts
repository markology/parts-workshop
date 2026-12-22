/**
 * IndexedDB persistence is disabled for canvas user content.
 * Maps, parts, nodes, edges, and impressions are stored only as ciphertext
 * in Postgres via the Canvas Adapter. This module remains unused so a future
 * persist() call cannot silently write plaintext working-map data.
 */
export function createIndexedDbStorage<T>(): never {
  throw new Error(
    "IndexedDB canvas persistence is disabled; use the encrypted Canvas Adapter"
  );
  void 0 as unknown as T;
}
