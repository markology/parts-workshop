/**
 * Memory-only client key holder.
 * Never persist raw keys, passphrases, recovery keys, or plaintext maps in localStorage.
 */

let masterKey: CryptoKey | null = null;
const mapDekByMapId = new Map<string, CryptoKey>();

/** Store the unlocked User Master Key for this browser session. */
export function setMasterKey(key: CryptoKey): void {
  masterKey = key;
}

export function getMasterKey(): CryptoKey | null {
  return masterKey;
}

export function hasMasterKey(): boolean {
  return masterKey !== null;
}

export function setMapDek(mapId: string, dek: CryptoKey): void {
  mapDekByMapId.set(mapId, dek);
}

export function getMapDek(mapId: string): CryptoKey | null {
  return mapDekByMapId.get(mapId) ?? null;
}

/** Clear all in-memory keys (logout / lock vault). */
export function clearKeys(): void {
  masterKey = null;
  mapDekByMapId.clear();
}

/** Test helper — inspect holder size without exposing key material. */
export function getHeldMapDekCount(): number {
  return mapDekByMapId.size;
}
