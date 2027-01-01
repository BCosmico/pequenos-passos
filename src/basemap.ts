// The map background (OpenFreeMap) under the Leaflet pins. This file is small; MapLibre is in ./basemap-gl and is
// downloaded only when addBasemap is first called. Nothing is requested from the map service before that.
import type * as L from 'leaflet';

/** The one place that names the map style. Positron is grey, so the teal and orange pins stand out. */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

export type BasemapCallbacks = {
  /** The background works (again): hide the notice. */
  onLoading?: () => void;
  /** The background is not available: show the notice. Pins, popups, zoom and dragging keep working. */
  onError?: (reason: 'chunk' | 'webgl' | 'style' | 'tiles' | 'context') => void;
};

/** Call once per Leaflet map. Never rejects. */
export async function addBasemap(map: L.Map, callbacks: BasemapCallbacks = {}): Promise<void> {
  map.setMaxZoom(18); // a vector layer sets no limit of its own
  let module: typeof import('./basemap-gl');
  try {
    module = await import('./basemap-gl');
  } catch {
    callbacks.onError?.('chunk');
    return;
  }
  try {
    module.mount(map, STYLE_URL, callbacks);
  } catch {
    callbacks.onError?.('webgl');
  }
}
