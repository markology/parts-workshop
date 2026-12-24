/**
 * Memory-only client key holder.
 * Never persist raw keys, passphrases, recovery keys, or plaintext maps in localStorage.
 */

let masterKey: CryptoKey | null = null;
let partsBankDek: CryptoKey | null = null;
let journalDek: CryptoKey | null = null;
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

export function setPartsBankDek(dek: CryptoKey): void {
  partsBankDek = dek;
}

export function getPartsBankDek(): CryptoKey | null {
  return partsBankDek;
}

export function setJournalDek(dek: CryptoKey): void {
  journalDek = dek;
}

export function getJournalDek(): CryptoKey | null {
  return journalDek;
}

/** Clear all in-memory keys (logout / lock vault). */
export function clearKeys(): void {
  masterKey = null;
  partsBankDek = null;
  journalDek = null;
  mapDekByMapId.clear();
}

/** Test helper — inspect holder size without exposing key material. */
export function getHeldMapDekCount(): number {
  return mapDekByMapId.size;
}
