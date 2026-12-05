import L, { type Coords, type DoneCallback } from 'leaflet';
import { SUPABASE_KEY } from '../lib/supabaseClient';

/**
 * Unified LandTech Map & Satellite Layer Configuration
 *
 * - Satellite & Wayback basemaps: served via AdaptiveSatelliteLayer, which
 *   detects the true highest native zoom per imagery release and geographic cell
 *   (up to z19 ~0.3m/px where available, stepping down cleanly to z18/z17/z16/z15/z14).
 * - Handles Esri Wayback HTTP 404s that omit CORS headers (which throw TypeError
 *   in browser fetch) by catching errors per zoom level and cropping the highest
 *   available native parent tile onto a HiDPI canvas — allowing smooth overzoom
 *   at z19–z21 without blank maps or false errors.
 * - Standard Map basemap: OpenStreetMap Standard Tiles (maxNativeZoom 19, no API key
 *   required), replacing CARTO Voyager which returned "API Key Required" tiles.
 * - Labels overlay: Esri World_Boundaries_and_Places (native up to z17, transparent).
 * - Historical / GEE overlay: AuthenticatedEarthEngineLayer (honest 10m/30m native caps).
 */

export const MAP_MIN_ZOOM = 5;
export const MAP_MAX_ZOOM = 21;
export const SATELLITE_MAX_NATIVE_PROBE_ZOOM = 19;
export const SATELLITE_MIN_FALLBACK_ZOOM = 14;
export const STANDARD_MAP_MAX_NATIVE_ZOOM = 19;

export const ESRI_WORLD_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const ESRI_REFERENCE_LABELS_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

export const OSM_STANDARD_MAP_URL =
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * Esri World Imagery returns a 2,521-byte JPEG displaying
 * "Map data not yet available" when a region has no native imagery at that zoom.
 */
const ESRI_PLACEHOLDER_BYTES = 2521;
const MIN_REAL_HIGH_ZOOM_TILE_BYTES = 2650;

// Shared in-memory LRU cache of decoded tile images to eliminate redundant downloads when zooming/panning
const MAX_CACHED_TILES = 240;
const decodedTileCache = new Map<string, HTMLImageElement>();

// Negative cache for URLs known to return 404 / CORS-blocked 404 / placeholder so we never spam retries
const MAX_FAILED_URLS = 800;
const failedTileUrls = new Set<string>();

// Regional native max-zoom cache keyed by `${urlTemplate}|${z12x}|${z12y}`
// Prevents 20+ simultaneous tiles at z19 from hammering 404 endpoints on Wayback releases that cap at z17/z18
const regionMaxZoomCache = new Map<string, number>();
const regionProbeInFlight = new Map<string, Promise<number>>();

function getCachedImage(url: string): HTMLImageElement | undefined {
  const existing = decodedTileCache.get(url);
  if (!existing) return undefined;
  decodedTileCache.delete(url);
  decodedTileCache.set(url, existing);
  return existing;
}

function setCachedImage(url: string, img: HTMLImageElement): void {
  if (decodedTileCache.size >= MAX_CACHED_TILES) {
    const oldestKey = decodedTileCache.keys().next().value;
    if (oldestKey) decodedTileCache.delete(oldestKey);
  }
  decodedTileCache.set(url, img);
}

function markFailedUrl(url: string): void {
  if (failedTileUrls.size >= MAX_FAILED_URLS) {
    const oldest = failedTileUrls.values().next().value;
    if (oldest) failedTileUrls.delete(oldest);
  }
  failedTileUrls.add(url);
}

function formatTileUrl(template: string, z: number, x: number, y: number): string {
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

function getRegionKey(template: string, coords: Coords): string {
  const refZ = 12;
  if (coords.z <= refZ) {
    return `${template}|${coords.z}|${coords.x}|${coords.y}`;
  }
  const shift = coords.z - refZ;
  const rx = Math.floor(coords.x / Math.pow(2, shift));
  const ry = Math.floor(coords.y / Math.pow(2, shift));
  return `${template}|${refZ}|${rx}|${ry}`;
}

/**
 * Fetches and decodes a satellite tile, returning `null` (NEVER throwing on HTTP 404
 * or CORS-blocked 404s from Esri Wayback) so the caller can seamlessly step down
 * to the highest genuine native parent tile.
 */
async function fetchValidSatelliteImage(
  url: string,
  z: number,
  signal?: AbortSignal
): Promise<HTMLImageElement | null> {
  const cached = getCachedImage(url);
  if (cached) return cached;
  if (failedTileUrls.has(url)) return null;

  let response: Response;
  try {
    response = await fetch(url, {
      mode: 'cors',
      cache: 'force-cache',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Esri Wayback returns HTTP 404 WITHOUT Access-Control-Allow-Origin headers
    // when a tile does not exist at z18/z19; browsers surface this as TypeError.
    // Treat as unavailable at this zoom level so we cleanly step down to parent native tiles.
    markFailedUrl(url);
    return null;
  }

  if (!response.ok) {
    markFailedUrl(url);
    return null;
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/')) {
    markFailedUrl(url);
    return null;
  }

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    markFailedUrl(url);
    return null;
  }

  // Detect Esri's 2,521-byte "Map data not yet available" JPEG tile at high zoom levels
  if (
    z >= 18 &&
    (blob.size === ESRI_PLACEHOLDER_BYTES || blob.size < MIN_REAL_HIGH_ZOOM_TILE_BYTES)
  ) {
    markFailedUrl(url);
    return null;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    setCachedImage(url, img);
    return img;
  } catch {
    markFailedUrl(url);
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Single-flight regional probe: determines the genuine maximum native zoom
 * for a given tile URL template at a given geographic cell (z12), caching the
 * result so viewport tiles immediately target the real native zoom without
 * spamming 404 requests.
 */
async function resolveRegionMaxNativeZoom(
  urlTemplate: string,
  coords: Coords,
  maxProbeZoom: number,
  minFallbackZoom: number
): Promise<number> {
  const regionKey = getRegionKey(urlTemplate, coords);
  const cached = regionMaxZoomCache.get(regionKey);
  if (cached !== undefined) return cached;

  const existing = regionProbeInFlight.get(regionKey);
  if (existing) return existing;

  const probePromise = (async () => {
    const startZ = maxProbeZoom;
    const floorZ = Math.min(startZ, minFallbackZoom);

    for (let z = startZ; z >= floorZ; z--) {
      let tx: number;
      let ty: number;
      if (z >= coords.z) {
        const scale = Math.pow(2, z - coords.z);
        tx = Math.floor(coords.x * scale + scale / 2);
        ty = Math.floor(coords.y * scale + scale / 2);
      } else {
        const scale = Math.pow(2, coords.z - z);
        tx = Math.floor(coords.x / scale);
        ty = Math.floor(coords.y / scale);
      }
      const url = formatTileUrl(urlTemplate, z, tx, ty);
      const img = await fetchValidSatelliteImage(url, z);
      if (img) {
        regionMaxZoomCache.set(regionKey, z);
        return z;
      }
    }

    // Do not permanently lock out if network failed completely; return floorZ for per-tile fallback
    return floorZ;
  })().finally(() => {
    regionProbeInFlight.delete(regionKey);
  });

  regionProbeInFlight.set(regionKey, probePromise);
  return probePromise;
}

export interface AdaptiveSatelliteLayerOptions {
  urlTemplate?: string;
  opacity?: number;
  attribution?: string;
  maxProbeZoom?: number;
  minFallbackZoom?: number;
  onLoadingChange?: (loading: boolean) => void;
  onNativeZoomDetected?: (zoom: number) => void;
  onTileFailure?: (failed: boolean) => void;
}

/**
 * High-resolution adaptive satellite & historical Wayback tile layer.
 * Detects and fetches genuine native imagery up to z19 (~0.3m/px where available).
 * If a tile or historical archive release caps at z18, z17, z16, or z15 (returning 404,
 * CORS-blocked 404, or Esri's 2521-byte placeholder), cleanly crops and draws the exact
 * sub-quadrant from the highest valid parent native tile onto a HiDPI canvas — supporting
 * smooth overzoom up to z21 while reporting the honest native zoom level.
 */
export class AdaptiveSatelliteLayer extends L.GridLayer {
  private urlTemplate: string;
  private maxProbeZoom: number;
  private minFallbackZoom: number;
  private activeLoads = 0;
  private consecutiveFailures = 0;
  private lastReportedNativeZoom: number | null = null;
  private onLoadingChangeCb?: (loading: boolean) => void;
  private onNativeZoomDetectedCb?: (zoom: number) => void;
  private onTileFailureCb?: (failed: boolean) => void;

  constructor(options: AdaptiveSatelliteLayerOptions = {}) {
    super({
      tileSize: 256,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      opacity: options.opacity ?? 1,
      keepBuffer: 4,
      updateWhenIdle: false,
      updateWhenZooming: false,
      attribution:
        options.attribution ??
        '&copy; Esri, Maxar, Earthstar Geographics · Satellite Imagery',
    });

    this.urlTemplate = options.urlTemplate ?? ESRI_WORLD_IMAGERY_URL;
    this.maxProbeZoom = options.maxProbeZoom ?? SATELLITE_MAX_NATIVE_PROBE_ZOOM;
    this.minFallbackZoom = options.minFallbackZoom ?? SATELLITE_MIN_FALLBACK_ZOOM;
    this.onLoadingChangeCb = options.onLoadingChange;
    this.onNativeZoomDetectedCb = options.onNativeZoomDetected;
    this.onTileFailureCb = options.onTileFailure;
  }

  private bumpLoading(delta: number): void {
    const prev = this.activeLoads;
    this.activeLoads = Math.max(0, this.activeLoads + delta);
    if (prev === 0 && this.activeLoads > 0) {
      this.onLoadingChangeCb?.(true);
    } else if (prev > 0 && this.activeLoads === 0) {
      this.onLoadingChangeCb?.(false);
    }
  }

  createTile(coords: Coords, done: DoneCallback): HTMLElement {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tileSize = 256;
    const canvas = document.createElement('canvas');
    canvas.width = tileSize * dpr;
    canvas.height = tileSize * dpr;
    canvas.style.width = `${tileSize}px`;
    canvas.style.height = `${tileSize}px`;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }

    this.bumpLoading(1);

    const loadTile = async () => {
      try {
        const targetZ = coords.z;
        let startZ = Math.min(targetZ, this.maxProbeZoom);

        // When zooming into high levels (z17+), use single-flight regional native zoom detection
        // so Wayback releases capped at z17/z18 immediately resolve native tiles without 404 storms
        if (targetZ >= 17) {
          const regionCap = await resolveRegionMaxNativeZoom(
            this.urlTemplate,
            coords,
            this.maxProbeZoom,
            this.minFallbackZoom
          );
          startZ = Math.min(targetZ, regionCap);
        }

        const minZ = Math.min(startZ, this.minFallbackZoom);

        let resolvedImg: HTMLImageElement | null = null;
        let resolvedZ = startZ;

        for (let z = startZ; z >= minZ; z--) {
          const shift = targetZ - z;
          const tx = Math.floor(coords.x / Math.pow(2, shift));
          const ty = Math.floor(coords.y / Math.pow(2, shift));
          const url = formatTileUrl(this.urlTemplate, z, tx, ty);

          const img = await fetchValidSatelliteImage(url, z);
          if (img) {
            resolvedImg = img;
            resolvedZ = z;
            break;
          }
        }

        if (resolvedImg && ctx) {
          const shift = targetZ - resolvedZ;
          if (shift === 0) {
            ctx.drawImage(resolvedImg, 0, 0, canvas.width, canvas.height);
          } else {
            const scale = Math.pow(2, shift);
            const subX = coords.x - Math.floor(coords.x / scale) * scale;
            const subY = coords.y - Math.floor(coords.y / scale) * scale;
            const srcW = resolvedImg.naturalWidth / scale;
            const srcH = resolvedImg.naturalHeight / scale;
            ctx.drawImage(
              resolvedImg,
              subX * srcW,
              subY * srcH,
              srcW,
              srcH,
              0,
              0,
              canvas.width,
              canvas.height
            );
          }

          if (this.lastReportedNativeZoom !== resolvedZ) {
            this.lastReportedNativeZoom = resolvedZ;
            this.onNativeZoomDetectedCb?.(resolvedZ);
          }
          if (this.consecutiveFailures > 0) {
            this.consecutiveFailures = 0;
            this.onTileFailureCb?.(false);
          }
          done(undefined, canvas);
        } else {
          this.consecutiveFailures += 1;
          if (this.consecutiveFailures >= 4) {
            this.onTileFailureCb?.(true);
          }
          done(new Error('Satellite tile unavailable at this location'), canvas);
        }
      } catch (err) {
        this.consecutiveFailures += 1;
        if (this.consecutiveFailures >= 4) {
          this.onTileFailureCb?.(true);
        }
        done(
          err instanceof Error ? err : new Error('Satellite tile load failed'),
          canvas
        );
      } finally {
        this.bumpLoading(-1);
      }
    };

    void loadTile();
    return canvas;
  }
}

/**
 * Creates the standard street/reference Map layer using OpenStreetMap Standard Tiles.
 * Requires NO API key, works reliably up to zoom 19 across Karnataka, and cleanly overzooms to z21.
 */
export function createStandardMapLayer(callbacks?: {
  onLoadingChange?: (loading: boolean) => void;
  onTileFailure?: (failed: boolean) => void;
}): L.TileLayer {
  let errorCount = 0;
  const layer = L.tileLayer(OSM_STANDARD_MAP_URL, {
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
    maxNativeZoom: STANDARD_MAP_MAX_NATIVE_ZOOM,
    keepBuffer: 4,
    attribution: '&copy; OpenStreetMap contributors',
  });

  layer.on('loading', () => callbacks?.onLoadingChange?.(true));
  layer.on('load', () => callbacks?.onLoadingChange?.(false));
  layer.on('tileerror', () => {
    errorCount += 1;
    if (errorCount >= 4) callbacks?.onTileFailure?.(true);
  });
  layer.on('tileload', () => {
    if (errorCount > 0) {
      errorCount = 0;
      callbacks?.onTileFailure?.(false);
    }
  });

  return layer;
}

/**
 * Creates the lightweight Esri place/boundary labels overlay for Satellite view.
 */
export function createSatelliteLabelsLayer(opacity = 0.88): L.TileLayer {
  return L.tileLayer(ESRI_REFERENCE_LABELS_URL, {
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
    maxNativeZoom: 17,
    opacity,
    keepBuffer: 3,
  });
}

/**
 * Shared Authenticated Google Earth Engine GridLayer (Sentinel-2 10m / Landsat 8 30m).
 * Uses honest native resolution caps (z15 for Sentinel-2 10m, z14 for Landsat 30m)
 * so GEE does not waste bandwidth generating synthetic high-z pixels, and emits clean loading events.
 */
export class AuthenticatedEarthEngineLayer extends L.GridLayer {
  private urlTemplate: string;
  private accessToken: string;
  private activeLoads = 0;
  private onLoadingChangeCb?: (loading: boolean) => void;

  constructor(
    urlTemplate: string,
    accessToken: string,
    options?: {
      opacity?: number;
      maxNativeZoom?: number;
      onLoadingChange?: (loading: boolean) => void;
    }
  ) {
    super({
      tileSize: 256,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      maxNativeZoom: options?.maxNativeZoom ?? 15,
      opacity: options?.opacity ?? 1,
      keepBuffer: 2,
      updateWhenIdle: true,
    });
    this.urlTemplate = urlTemplate;
    this.accessToken = accessToken;
    this.onLoadingChangeCb = options?.onLoadingChange;
  }

  private bumpLoading(delta: number): void {
    const prev = this.activeLoads;
    this.activeLoads = Math.max(0, this.activeLoads + delta);
    if (prev === 0 && this.activeLoads > 0) {
      this.onLoadingChangeCb?.(true);
    } else if (prev > 0 && this.activeLoads === 0) {
      this.onLoadingChangeCb?.(false);
    }
  }

  createTile(coords: Coords, done: DoneCallback): HTMLElement {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');

    const url = formatTileUrl(this.urlTemplate, coords.z, coords.x, coords.y);
    this.bumpLoading(1);

    fetch(url, {
      cache: 'force-cache',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${this.accessToken}`,
      },
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Earth Engine tile error: ${response.status}`);
        }
        return response.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        tile.onload = () => {
          URL.revokeObjectURL(objectUrl);
          this.bumpLoading(-1);
          done(undefined, tile);
        };
        tile.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          this.bumpLoading(-1);
          done(new Error('Could not display Earth Engine tile.'), tile);
        };
        tile.src = objectUrl;
      })
      .catch((error) => {
        this.bumpLoading(-1);
        done(
          error instanceof Error ? error : new Error('Tile request failed'),
          tile
        );
      });

    return tile;
  }
}
