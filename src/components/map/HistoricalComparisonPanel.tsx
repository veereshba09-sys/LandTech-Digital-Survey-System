import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  AlertCircle,
  Calendar,
  Cloud,
  Info,
  Layers,
  Link2,
  Loader2,
  Satellite,
  TrendingUp,
} from 'lucide-react';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from '../../lib/supabaseClient';
import { createSentinelMapService } from '../../services/landTechServices';
import type { SatelliteDatasetChoice, SentinelMapResult } from '../../types';
import {
  AdaptiveSatelliteLayer,
  AuthenticatedEarthEngineLayer,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
} from '../../config/mapLayers';

interface HistoricalComparisonPanelProps {
  surveyNumber: string;
  boundaryGeojson: GeoJsonObject | null;
}

function parseGeo(value: unknown): GeoJsonObject | null {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) return null;
    const obj = parsed as GeoJsonObject;
    return L.geoJSON(obj).getBounds().isValid() ? obj : null;
  } catch {
    return null;
  }
}

function describeNdviChange(pastNdvi: number, recentNdvi: number): {
  headline: string;
  explanation: string;
  deltaText: string;
} {
  const delta = Number((recentNdvi - pastNdvi).toFixed(3));
  const deltaText = `${delta >= 0 ? '+' : ''}${delta.toFixed(3)}`;

  if (delta >= 0.12) {
    return {
      headline: 'Increased vegetation / active cropping',
      deltaText,
      explanation:
        'Mean parcel NDVI increased significantly between the two acquisition dates, indicating denser crop canopy, irrigation expansion, or transition from fallow soil to active cultivation.',
    };
  }
  if (delta <= -0.12) {
    return {
      headline: 'Reduced vegetation / possible clearing or harvest',
      deltaText,
      explanation:
        'Mean parcel NDVI dropped notably between periods. This may indicate post-harvest fallow soil, land clearing, moisture stress, or non-agricultural surface alteration inside the boundary.',
    };
  }
  return {
    headline: 'Stable agricultural land cover',
    deltaText,
    explanation:
      'Vegetation reflectance inside the registered parcel polygon remained broadly consistent across both satellite passes with minor seasonal variation.',
  };
}

function SynchronizedSatelliteViewport({
  result,
  layerMode,
  boundary,
  onMapReady,
  onSyncMove,
}: {
  result: SentinelMapResult;
  layerMode: 'rgb' | 'ndvi';
  boundary: GeoJsonObject | null;
  onMapReady: (map: L.Map | null) => void;
  onSyncMove: (center: L.LatLng, zoom: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const onSyncMoveRef = useRef(onSyncMove);
  const onMapReadyRef = useRef(onMapReady);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(16);
  const [nativeZoom, setNativeZoom] = useState<number | null>(null);

  useEffect(() => {
    onSyncMoveRef.current = onSyncMove;
  }, [onSyncMove]);

  useEffect(() => {
    onMapReadyRef.current = onMapReady;
  }, [onMapReady]);

  useEffect(() => {
    if (!containerRef.current) return;

    setTileError(false);
    setNativeZoom(null);

    const map = L.map(containerRef.current, {
      center: [13.0827, 77.5913],
      zoom: 16,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomControl: true,
    });
    mapRef.current = map;
    onMapReadyRef.current(map);

    // Emit view changes for synchronized side-by-side panning & zooming
    const emitMove = () => {
      setCurrentZoom(map.getZoom());
      onSyncMoveRef.current(map.getCenter(), map.getZoom());
    };
    map.on('moveend', emitMove);
    map.on('zoomend', emitMove);

    let eeLayer: AuthenticatedEarthEngineLayer | null = null;
    let cancelled = false;

    const activeMapName =
      layerMode === 'ndvi' && result.ndviMapName
        ? result.ndviMapName
        : result.mapName;

    if (
      result.source === 'earth-engine' &&
      supabase &&
      SUPABASE_URL &&
      SUPABASE_KEY
    ) {
      // Subtle high-resolution base underlay underneath Earth Engine cloud-masked pixels
      new AdaptiveSatelliteLayer({
        opacity: 0.35,
        attribution: 'Google Earth Engine · Sentinel-2 / Landsat',
      }).addTo(map);

      supabase.auth.getSession().then(({ data }) => {
        if (!cancelled && data.session && mapRef.current) {
          const tileUrl =
            `${SUPABASE_URL}/functions/v1/earth-engine` +
            `?action=tile&mapName=${encodeURIComponent(activeMapName)}` +
            '&z={z}&x={x}&y={y}';
          eeLayer = new AuthenticatedEarthEngineLayer(
            tileUrl,
            data.session.access_token,
            {
              maxNativeZoom: result.sensor === 'landsat' ? 14 : 15,
              onLoadingChange: setTilesLoading,
            }
          );
          eeLayer.addTo(mapRef.current);
        }
      });
    } else if (result.tileUrlTemplate) {
      // Real dated Esri World Imagery Wayback archive tiles at highest available native zoom (up to z19)
      new AdaptiveSatelliteLayer({
        urlTemplate: result.tileUrlTemplate,
        attribution: `&copy; Esri Wayback (${result.actualAcquisitionDate})`,
        onLoadingChange: setTilesLoading,
        onNativeZoomDetected: setNativeZoom,
        onTileFailure: setTileError,
      }).addTo(map);
    }

    if (boundary) {
      const geoLayer = L.geoJSON(boundary, {
        style: {
          color: '#fa1515',
          weight: 2.5,
          fillColor: '#f60901',
          fillOpacity: 0.25,
        },
      }).addTo(map);
      const bounds = geoLayer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 18 });
      }
    }

    const timer = window.setTimeout(() => map.invalidateSize(), 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      map.off('moveend', emitMove);
      map.off('zoomend', emitMove);
      if (eeLayer) map.removeLayer(eeLayer);
      onMapReadyRef.current(null);
      map.remove();
      mapRef.current = null;
    };
  }, [result, layerMode, boundary]);

  const resolutionLabel =
    result.source === 'earth-engine'
      ? result.sensor === 'landsat'
        ? currentZoom > 14
          ? 'Landsat 8 · 30m native (overzoomed)'
          : 'Landsat 8 · 30m native'
        : currentZoom > 15
          ? 'Sentinel-2 · 10m native (overzoomed)'
          : 'Sentinel-2 · 10m native'
      : nativeZoom === null
        ? 'Esri Wayback · Detecting native zoom...'
        : currentZoom > nativeZoom
          ? `Wayback · Overzoomed from z${nativeZoom} native`
          : `Wayback · Native z${nativeZoom}`;

  return (
    <div className="space-y-2">
      <div className="relative isolate z-0 overflow-hidden rounded-xl border border-[#E5EAE5] bg-[#0F1713] dark:border-[#232F28]">
        <div
          ref={containerRef}
          className="relative z-0 h-[340px] w-full sm:h-[360px]"
        />

        {tilesLoading && (
          <div className="pointer-events-none absolute top-3 right-3 z-10">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white shadow-xs backdrop-blur-sm">
              <Loader2 className="h-3 w-3 animate-spin text-[#B7D9A8]" />
              Loading imagery...
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 max-w-[calc(100%-150px)]">
          <span className="inline-block truncate rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white/95 backdrop-blur-sm">
            Zoom {currentZoom} · {resolutionLabel}
          </span>
        </div>
      </div>

      {tileError && !tilesLoading && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-[#F2E0B6] bg-[#FDF6E4] px-3 py-2 text-[11px] text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Archived imagery coverage is limited for this coordinate in the selected release ({result.actualAcquisitionDate}). Try choosing a nearby historical date range.
          </span>
        </div>
      )}
    </div>
  );
}

export function HistoricalComparisonPanel({
  surveyNumber,
  boundaryGeojson,
}: HistoricalComparisonPanelProps) {
  const boundary = useMemo(() => parseGeo(boundaryGeojson), [boundaryGeojson]);

  // Default to two clearly distinct historical periods (2018 vs 2025) so differences are immediately verifiable
  const [pastStart, setPastStart] = useState('2018-01-01');
  const [pastEnd, setPastEnd] = useState('2018-06-30');
  const [recentStart, setRecentStart] = useState('2024-10-01');
  const [recentEnd, setRecentEnd] = useState('2025-03-01');
  const [cloudLimit, setCloudLimit] = useState(30);
  const [dataset, setDataset] = useState<SatelliteDatasetChoice>('auto');
  const [layerMode, setLayerMode] = useState<'rgb' | 'ndvi'>('rgb');
  const [syncEnabled, setSyncEnabled] = useState(true);

  const [pastResult, setPastResult] = useState<SentinelMapResult | null>(null);
  const [recentResult, setRecentResult] = useState<SentinelMapResult | null>(
    null
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const pastMapRef = useRef<L.Map | null>(null);
  const recentMapRef = useRef<L.Map | null>(null);
  const syncingRef = useRef(false);

  // Reset results when switching parcels
  useEffect(() => {
    setPastResult(null);
    setRecentResult(null);
    setError('');
    setLayerMode('rgb');
  }, [surveyNumber]);

  const syncPeerMap = useCallback(
    (source: 'past' | 'recent', center: L.LatLng, zoom: number) => {
      if (!syncEnabled || syncingRef.current) return;
      const target =
        source === 'past' ? recentMapRef.current : pastMapRef.current;
      if (!target) return;

      const targetCenter = target.getCenter();
      const sameCenter =
        Math.abs(targetCenter.lat - center.lat) < 1e-6 &&
        Math.abs(targetCenter.lng - center.lng) < 1e-6;
      if (sameCenter && target.getZoom() === zoom) return;

      syncingRef.current = true;
      target.setView(center, zoom, { animate: false });
      window.setTimeout(() => {
        syncingRef.current = false;
      }, 60);
    },
    [syncEnabled]
  );

  const handleCompare = async () => {
    if (loading) return;
    setError('');

    if (!pastStart || !pastEnd || !recentStart || !recentEnd) {
      setError('Please select start and end dates for both periods.');
      return;
    }
    if (pastStart >= pastEnd || recentStart >= recentEnd) {
      setError('Each period end date must be later than its start date.');
      return;
    }
    if (pastStart === recentStart && pastEnd === recentEnd) {
      setError(
        'Please select two different historical periods to compare changes over time.'
      );
      return;
    }

    setLoading(true);
    try {
      const past = await createSentinelMapService(
        pastStart,
        pastEnd,
        cloudLimit,
        {
          geometry: boundary,
          dataset,
          includeNdvi: true,
        }
      );

      // Ensure Wayback fallback picks a genuinely distinct historical release when two dates are compared
      const recent = await createSentinelMapService(
        recentStart,
        recentEnd,
        cloudLimit,
        {
          geometry: boundary,
          dataset,
          includeNdvi: true,
          excludeReleaseNum: past.releaseNum,
        }
      );

      setPastResult(past);
      setRecentResult(recent);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve historical satellite imagery.'
      );
    } finally {
      setLoading(false);
    }
  };

  const hasNdviLayers = Boolean(
    pastResult?.ndviMapName && recentResult?.ndviMapName
  );
  const ndviComparison =
    typeof pastResult?.meanNdvi === 'number' &&
    typeof recentResult?.meanNdvi === 'number'
      ? describeNdviChange(pastResult.meanNdvi, recentResult.meanNdvi)
      : null;

  return (
    <section className="relative z-0 rounded-xl border border-[#E5EAE5] bg-white p-5 sm:p-6 dark:border-[#232F28] dark:bg-[#131B17]">
      {/* Header + Sensor & Cloud Controls */}
      <div className="flex flex-col gap-4 border-b border-[#E5EAE5] pb-5 dark:border-[#232F28] xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Google Earth Engine · Sentinel-2 &amp; Landsat Archive
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-[#202923] dark:text-[#ECF2EE]">
            Historical Land Comparison
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
            Retrieve date-specific satellite captures for Survey No.{' '}
            <strong className="font-mono text-[#202923] dark:text-[#ECF2EE]">
              {surveyNumber}
            </strong>{' '}
            with synchronized pan/zoom and parcel boundary overlay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 shrink-0 text-[#174C38] dark:text-[#B7D9A8]" />
            <select
              value={dataset}
              onChange={(e) =>
                setDataset(e.target.value as SatelliteDatasetChoice)
              }
              aria-label="Satellite imagery dataset"
              className="h-9 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-2.5 text-xs font-medium text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              <option value="auto">Auto (Sentinel-2 / Landsat)</option>
              <option value="sentinel2">Sentinel-2 (10m · 2017+)</option>
              <option value="landsat">Landsat 8 L2 (30m · 2013+)</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-2.5 py-1 text-[#77827B] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#9AA8A0]">
            <Cloud className="h-3.5 w-3.5 shrink-0 text-[#174C38] dark:text-[#B7D9A8]" />
            <label htmlFor="historical-cloud-limit" className="whitespace-nowrap">
              Max cloud
            </label>
            <input
              id="historical-cloud-limit"
              type="number"
              min={0}
              max={100}
              value={cloudLimit}
              onChange={(e) =>
                setCloudLimit(
                  Math.max(0, Math.min(100, Number(e.target.value) || 0))
                )
              }
              aria-label="Maximum cloud coverage percentage"
              className="h-7 w-14 rounded-md border border-[#E5EAE5] bg-white px-2 text-center font-mono text-xs tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
            />
            <span>%</span>
          </div>
        </div>
      </div>

      {/* Period Date Pickers */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
              <Calendar className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
              Earlier historical period
            </div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Baseline capture
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="past-start"
                className="block text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]"
              >
                Start date
              </label>
              <input
                id="past-start"
                type="date"
                value={pastStart}
                onChange={(e) => setPastStart(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 text-xs tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
              />
            </div>
            <div>
              <label
                htmlFor="past-end"
                className="block text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]"
              >
                End date
              </label>
              <input
                id="past-end"
                type="date"
                value={pastEnd}
                onChange={(e) => setPastEnd(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 text-xs tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
              <Calendar className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
              Recent comparison period
            </div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Current observation
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="recent-start"
                className="block text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]"
              >
                Start date
              </label>
              <input
                id="recent-start"
                type="date"
                value={recentStart}
                onChange={(e) => setRecentStart(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 text-xs tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
              />
            </div>
            <div>
              <label
                htmlFor="recent-end"
                className="block text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]"
              >
                End date
              </label>
              <input
                id="recent-end"
                type="date"
                value={recentEnd}
                onChange={(e) => setRecentEnd(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 text-xs tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Action Bar: Compare + Sync Pan/Zoom + RGB/NDVI Toggle */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCompare}
            disabled={loading || !boundary}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Retrieving historical imagery...
              </>
            ) : (
              <>
                <Satellite className="h-4 w-4" />
                Compare satellite imagery
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSyncEnabled((v) => !v)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              syncEnabled
                ? 'border-[#174C38] bg-[#EAF3EC] text-[#174C38] dark:border-[#8BAF96] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                : 'border-[#E5EAE5] bg-white text-[#77827B] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#9AA8A0]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {syncEnabled ? 'Synchronized zoom & pan: On' : 'Sync zoom & pan: Off'}
          </button>
        </div>

        {hasNdviLayers && (
          <div className="flex items-center rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-0.5 dark:border-[#26342C] dark:bg-[#18221D]">
            <button
              type="button"
              onClick={() => setLayerMode('rgb')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                layerMode === 'rgb'
                  ? 'bg-white text-[#174C38] shadow-xs dark:bg-[#131B17] dark:text-[#B7D9A8]'
                  : 'text-[#77827B]'
              }`}
            >
              Natural RGB
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('ndvi')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                layerMode === 'ndvi'
                  ? 'bg-white text-[#174C38] shadow-xs dark:bg-[#131B17] dark:text-[#B7D9A8]'
                  : 'text-[#77827B]'
              }`}
            >
              Vegetation NDVI
            </button>
          </div>
        )}
      </div>

      {!boundary && (
        <p className="mt-3 text-xs text-[#8A5A00] dark:text-[#F4CB73]">
          Valid parcel boundary GeoJSON is required for historical comparison.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 py-2.5 text-xs text-[#B42318] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Side-by-Side Synchronized Maps */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Earlier Capture */}
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Earlier satellite capture
              </h3>
              <p className="font-mono text-[11px] tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                Selected: {pastStart} → {pastEnd}
              </p>
            </div>
            {pastResult && (
              <span className="shrink-0 rounded-md border border-[#E5EAE5] bg-[#FAFBF9] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8]">
                Acquired: {pastResult.actualAcquisitionDate}
              </span>
            )}
          </div>

          {pastResult ? (
            <>
              <SynchronizedSatelliteViewport
                result={pastResult}
                layerMode={layerMode}
                boundary={boundary}
                onMapReady={(m) => {
                  pastMapRef.current = m;
                }}
                onSyncMove={(c, z) => syncPeerMap('past', c, z)}
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                <span>{pastResult.dataset}</span>
                {typeof pastResult.meanNdvi === 'number' && (
                  <span className="font-mono font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                    Mean NDVI: {pastResult.meanNdvi.toFixed(3)}
                  </span>
                )}
              </div>
              {pastResult.nearestFallbackUsed && (
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#8A5A00] dark:text-[#F4CB73]">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Nearest valid archived capture shown ({pastResult.actualAcquisitionDate}).
                </p>
              )}
            </>
          ) : (
            <div className="flex h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-[#D5DDD6] bg-[#FAFBF9] px-6 text-center dark:border-[#2A3830] dark:bg-[#18221D]">
              <Satellite className="h-6 w-6 text-[#8BAF96]" />
              <p className="mt-2.5 text-xs font-medium text-[#202923] dark:text-[#ECF2EE]">
                Baseline satellite view ready
              </p>
              <p className="mt-1 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                Click "Compare satellite imagery" to load the earlier dated capture for this parcel.
              </p>
            </div>
          )}
        </div>

        {/* Recent Capture */}
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Recent satellite capture
              </h3>
              <p className="font-mono text-[11px] tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                Selected: {recentStart} → {recentEnd}
              </p>
            </div>
            {recentResult && (
              <span className="shrink-0 rounded-md border border-[#E5EAE5] bg-[#FAFBF9] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8]">
                Acquired: {recentResult.actualAcquisitionDate}
              </span>
            )}
          </div>

          {recentResult ? (
            <>
              <SynchronizedSatelliteViewport
                result={recentResult}
                layerMode={layerMode}
                boundary={boundary}
                onMapReady={(m) => {
                  recentMapRef.current = m;
                }}
                onSyncMove={(c, z) => syncPeerMap('recent', c, z)}
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                <span>{recentResult.dataset}</span>
                {typeof recentResult.meanNdvi === 'number' && (
                  <span className="font-mono font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                    Mean NDVI: {recentResult.meanNdvi.toFixed(3)}
                  </span>
                )}
              </div>
              {recentResult.nearestFallbackUsed && (
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#8A5A00] dark:text-[#F4CB73]">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Nearest valid archived capture shown ({recentResult.actualAcquisitionDate}).
                </p>
              )}
            </>
          ) : (
            <div className="flex h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-[#D5DDD6] bg-[#FAFBF9] px-6 text-center dark:border-[#2A3830] dark:bg-[#18221D]">
              <Satellite className="h-6 w-6 text-[#8BAF96]" />
              <p className="mt-2.5 text-xs font-medium text-[#202923] dark:text-[#ECF2EE]">
                Recent satellite view ready
              </p>
              <p className="mt-1 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                Zooming or panning either map keeps both views aligned over the red parcel boundary.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Historical Change Detection Summary */}
      {pastResult && recentResult && (
        <div className="mt-5 rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
              <TrendingUp className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
              Historical Change Detection Summary
            </div>
            <span className="font-mono text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              {pastResult.actualAcquisitionDate} →{' '}
              {recentResult.actualAcquisitionDate}
            </span>
          </div>

          {ndviComparison ? (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <strong className="text-[#174C38] dark:text-[#B7D9A8]">
                  {ndviComparison.headline}
                </strong>
                <span aria-hidden="true" className="text-[#CBD3CD]">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[#202923] dark:text-[#ECF2EE]">
                  NDVI Shift: {ndviComparison.deltaText}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#525E57] dark:text-[#9AA8A0]">
                {ndviComparison.explanation}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-[#525E57] dark:text-[#9AA8A0]">
              Displaying two distinct archived satellite captures (
              <strong className="font-mono text-[#202923] dark:text-[#ECF2EE]">
                {pastResult.actualAcquisitionDate}
              </strong>{' '}
              vs{' '}
              <strong className="font-mono text-[#202923] dark:text-[#ECF2EE]">
                {recentResult.actualAcquisitionDate}
              </strong>
              ) with the registered red parcel boundary overlaid on both views.
              Inspect crop bund shifts, cleared patches, and structural changes
              directly using synchronized zoom. Configure{' '}
              <code className="font-mono text-[11px]">VITE_SUPABASE_URL</code> +{' '}
              <code className="font-mono text-[11px]">EE_SERVICE_ACCOUNT_JSON</code>{' '}
              to enable automated Google Earth Engine Sentinel-2 / Landsat NDVI
              change scoring.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#77827B] dark:text-[#8E9C93]">
        <span>
          Imagery availability depends on satellite pass dates and cloud cover.
          Visual monitoring aid, not legal boundary adjudication.
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-3.5 rounded-[2px] border border-[#fa1515] bg-[#f60901]/25" />
          Registered parcel boundary
        </span>
      </div>
    </section>
  );
}
