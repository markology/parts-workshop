type MapReloadListener = (mapId: string) => void;

const listeners = new Set<MapReloadListener>();

export function subscribeMapReload(listener: MapReloadListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyMapReload(mapId: string): void {
  for (const listener of listeners) listener(mapId);
}
