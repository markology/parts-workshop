/** Stable DB ids derived from map + canvas ids so React Flow ids can round-trip. */
export function dbNodeId(mapId: string, canvasId: string): string {
  return `${mapId}__${canvasId}`;
}

export function dbEdgeId(mapId: string, canvasId: string): string {
  return `${mapId}__e__${canvasId}`;
}

export function canvasIdFromDbNodeId(mapId: string, dbId: string): string {
  const prefix = `${mapId}__`;
  return dbId.startsWith(prefix) ? dbId.slice(prefix.length) : dbId;
}
