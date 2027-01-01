// MapLibre inside Leaflet. Loaded only through src/basemap.ts.
import { setWorkerUrl } from 'maplibre-gl';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import css from 'maplibre-gl/dist/maplibre-gl.css?inline';
import type { BasemapCallbacks } from './basemap';

const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const ATTRIBUTION = `${link('https://openfreemap.org', 'OpenFreeMap')} ${link('https://www.openmaptiles.org/', '© OpenMapTiles')} Data from ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;
const VECTOR = 'openmaptiles'; // the source that carries the streets
const GRACE = 2000; // a short failure that recovers shows no notice
const STALL = 15000; // no answer at all

// MapLibre 6 looks for its worker beside its own file, which a bundle moves.
setWorkerUrl(workerUrl);

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); // MapLibre 6 needs WebGL 2
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function mount(map: L.Map, style: string, { onLoading, onError }: BasemapCallbacks) {
  if (!hasWebGL()) return onError?.('webgl');
  if (!document.getElementById('maplibre-css')) {
    const tag = document.createElement('style');
    tag.id = 'maplibre-css';
    tag.textContent = css;
    document.head.prepend(tag); // first, so the page's own styles still win
  }

  const layer = maplibreGL({
    style,
    interactive: false, // Leaflet handles all input
    attributionControl: { customAttribution: ATTRIBUTION }, // shown by Leaflet's control, not MapLibre's
    fadeDuration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300,
  } as Parameters<typeof maplibreGL>[0]);
  try {
    layer.addTo(map);
  } catch (error) {
    // Half-added: give Leaflet something to remove, so later moves do not reach a missing map.
    (layer as any)._glMap ??= { remove() {} };
    map.removeLayer(layer);
    throw error;
  }
  layer.getContainer()!.setAttribute('aria-hidden', 'true');
  const gl = layer.getMaplibreMap()!;

  // One notice state, so repeated errors do not make it flicker.
  let failed = false, lost = false, styled = false;
  let pending: number | undefined, stall: number | undefined;
  const fail = (reason: 'style' | 'tiles' | 'context') => {
    clearTimeout(pending); pending = undefined;
    if (!failed) { failed = true; onError?.(reason); }
  };
  const ok = () => {
    clearTimeout(stall);
    if (lost) return;
    clearTimeout(pending); pending = undefined;
    if (failed) { failed = false; onLoading?.(); }
  };
  onLoading?.();
  stall = window.setTimeout(() => fail(styled ? 'tiles' : 'style'), STALL);
  gl.on('style.load', () => { styled = true; });
  gl.on('error', () => {
    if (!styled) return fail('style');
    // Wait: one failed tile among many good ones is not worth a notice.
    if (!failed) pending ??= window.setTimeout(() => fail('tiles'), GRACE);
  });
  gl.on('data', (e: any) => { if (e.dataType === 'source' && e.sourceId === VECTOR && e.tile?.state === 'loaded') ok(); });
  gl.on('webglcontextlost', () => { lost = true; fail('context'); });
  gl.on('webglcontextrestored', () => { lost = false; ok(); });
  // MapLibre does not ask for a failed style again.
  const retry = () => { if (!styled) gl.setStyle(style); };
  window.addEventListener('online', retry);
  layer.once('remove', () => { window.removeEventListener('online', retry); clearTimeout(pending); clearTimeout(stall); });
}
