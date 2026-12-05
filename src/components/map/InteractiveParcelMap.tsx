import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  AlertTriangle,
  Check,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  Satellite,
} from 'lucide-react';
import {
  AdaptiveSatelliteLayer,
  AuthenticatedEarthEngineLayer,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  createSatelliteLabelsLayer,
  createStandardMapLayer,
} from '../../config/mapLayers';
import { acresToHectares } from '../../data/landRecords';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from '../../lib/supabaseClient';
import { createSentinelMapService } from '../../services/landTechServices';
import type { LandParcelRecord } from '../../types';
import { LandTechBadge } from '../LandTechBadge';

function parseBoundary(value: unknown): GeoJsonObject | null {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) {
      return null;
    }
    const geo = parsed as GeoJsonObject;
    const layer = L.geoJSON(geo);
    return layer.getBounds().isValid() ? geo : null;
  } catch {
    return null;
  }
}

function extractVertices(geo: GeoJsonObject): Array<[number, number]> {
  const vertices: Array<[number, number]> = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    if (obj.type === 'Feature' && obj.geometry) {
      walk(obj.geometry);
    } else if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
      obj.features.forEach(walk);
    } else if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
      const ring = obj.coordinates[0] as Array<[number, number]> | undefined;
      if (Array.isArray(ring)) {
        const limit =
          ring.length > 1 &&
          ring[0][0] === ring[ring.length - 1][0] &&
          ring[0][1] === ring[ring.length - 1][1]
            ? ring.length - 1
            : ring.length;
        for (let i = 0; i < limit; i++) {
          const [lng, lat] = ring[i];
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            vertices.push([lat, lng]);
          }
        }
      }
    }
  };
  walk(geo);
  return vertices;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[ch] ?? ch;
  });
}

interface InteractiveParcelMapProps {
  parcel?: LandParcelRecord | null;
  parcels?: LandParcelRecord[];
  heightClass?: string;
  compact?: boolean;
  onSelectParcel?: (parcel: LandParcelRecord) => void;
}

export function InteractiveParcelMap({
  parcel,
  parcels,
  heightClass = 'h-[480px]',
  compact = false,
  onSelectParcel,
}: InteractiveParcelMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.Layer | null>(null);
  const labelsTileRef = useRef<L.TileLayer | null>(null);
  const sentinelLayerRef = useRef<L.Layer | null>(null);
  const featureGroupRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<'satellite' | 'streets'>('satellite');
  const [currentZoom, setCurrentZoom] = useState<number>(15);
  const [nativeZoom, setNativeZoom] = useState<number>(18);
  const [tilesLoading, setTilesLoading] = useState<boolean>(false);
  const [tileWarning, setTileWarning] = useState(false);

  const [sentinelMapName, setSentinelMapName] = useState<string | null>(null);
  const [sentinelSource, setSentinelSource] = useState<
    'earth-engine' | 'esri-wayback-archive'
  >('esri-wayback-archive');
  const [sentinelTileUrl, setSentinelTileUrl] = useState<string | null>(null);
  const [sentinelDateLabel, setSentinelDateLabel] = useState<string>('');
  const [showSentinel, setShowSentinel] = useState(false);
  const [sentinelLoading, setSentinelLoading] = useState(false);
  const [sentinelError, setSentinelError] = useState('');
  const [sentinelOpacity, setSentinelOpacity] = useState(65);

  const itemsToRender = useMemo(() => {
    if (parcel) return [parcel];
    return parcels ?? [];
  }, [parcel, parcels]);

  const onSelectParcelRef = useRef(onSelectParcel);
  useEffect(() => {
    onSelectParcelRef.current = onSelectParcel;
  }, [onSelectParcel]);

  // Initialize Leaflet map with smooth high-zoom range
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.0827, 77.5913],
      zoom: 15,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomControl: false,
    });

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    featureGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 180);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      baseTileRef.current = null;
      labelsTileRef.current = null;
      sentinelLayerRef.current = null;
      featureGroupRef.current = null;
    };
  }, []);

  // Unified high-res Satellite (adaptive native z18-19) & OpenStreetMap Standard Map (no API key)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseTileRef.current) map.removeLayer(baseTileRef.current);
    if (labelsTileRef.current) map.removeLayer(labelsTileRef.current);
    setTileWarning(false);
    setTilesLoading(false);

    if (basemap === 'satellite') {
      const imagery = new AdaptiveSatelliteLayer({
        onLoadingChange: setTilesLoading,
        onNativeZoomDetected: setNativeZoom,
        onTileFailure: setTileWarning,
      });
      imagery.addTo(map);
      imagery.bringToBack();

      const labels = createSatelliteLabelsLayer(0.88).addTo(map);

      baseTileRef.current = imagery;
      labelsTileRef.current = labels;
    } else {
      const streets = createStandardMapLayer({
        onLoadingChange: setTilesLoading,
        onTileFailure: setTileWarning,
      }).addTo(map);
      streets.bringToBack();

      baseTileRef.current = streets;
      labelsTileRef.current = null;
    }
  }, [basemap]);

  // Sentinel-2 / Wayback Satellite Overlay layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (sentinelLayerRef.current) {
      map.removeLayer(sentinelLayerRef.current);
      sentinelLayerRef.current = null;
    }

    if (!showSentinel || !sentinelMapName) return;

    let cancelled = false;

    const attachLayer = async () => {
      if (
        sentinelSource === 'earth-engine' &&
        supabase &&
        SUPABASE_URL &&
        SUPABASE_KEY
      ) {
        const { data } = await supabase.auth.getSession();
        if (!cancelled && data.session) {
          const tileUrl =
            `${SUPABASE_URL}/functions/v1/earth-engine` +
            `?action=tile&mapName=${encodeURIComponent(sentinelMapName)}` +
            '&z={z}&x={x}&y={y}';

          const eeLayer = new AuthenticatedEarthEngineLayer(
            tileUrl,
            data.session.access_token,
            {
              opacity: sentinelOpacity / 100,
              maxNativeZoom: 15,
              onLoadingChange: setTilesLoading,
            }
          );
          eeLayer.addTo(map);
          sentinelLayerRef.current = eeLayer;
          return;
        }
      }

      if (!cancelled && sentinelTileUrl) {
        const archiveLayer = new AdaptiveSatelliteLayer({
          urlTemplate: sentinelTileUrl,
          opacity: sentinelOpacity / 100,
          attribution: 'Esri Wayback Satellite Archive',
          onLoadingChange: setTilesLoading,
        }).addTo(map);
        sentinelLayerRef.current = archiveLayer;
      }
    };

    void attachLayer();

    return () => {
      cancelled = true;
      if (sentinelLayerRef.current && mapRef.current) {
        mapRef.current.removeLayer(sentinelLayerRef.current);
        sentinelLayerRef.current = null;
      }
    };
  }, [
    showSentinel,
    sentinelMapName,
    sentinelSource,
    sentinelTileUrl,
    sentinelOpacity,
  ]);

  const fitFeatures = () => {
    const map = mapRef.current;
    if (!map) return;

    const allBounds = L.latLngBounds([]);
    itemsToRender.forEach((item) => {
      const geo = parseBoundary(item.boundaryGeojson);
      if (geo) {
        allBounds.extend(L.geoJSON(geo).getBounds());
      } else if (
        Number.isFinite(item.latitude) &&
        Number.isFinite(item.longitude)
      ) {
        allBounds.extend([item.latitude, item.longitude]);
      }
    });

    if (allBounds.isValid()) {
      map.fitBounds(allBounds, {
        padding: compact ? [28, 28] : [56, 56],
        maxZoom: parcel ? 18 : 13,
        animate: true,
      });
    }
  };

  // Render parcel boundaries using Section 8 color specification:
  // Selected parcel: Red (#fa1515), fill #f60901, opacity 0.25
  // Unselected parcels: Green (#22c55e), fill #22c55e, opacity 0.18
  useEffect(() => {
    const group = featureGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    itemsToRender.forEach((item) => {
      const geo = parseBoundary(item.boundaryGeojson);
      const isSelected = Boolean(parcel && parcel.id === item.id);

      if (geo) {
        const poly = L.geoJSON(geo, {
          style: () =>
            isSelected
              ? {
                  color: '#fa1515',
                  weight: 2.5,
                  fillColor: '#f60901',
                  fillOpacity: 0.25,
                }
              : {
                  color: '#22c55e',
                  weight: 2,
                  fillColor: '#22c55e',
                  fillOpacity: 0.18,
                },
          onEachFeature: (_feature, layer) => {
            const safeSurvey = escapeHtml(item.surveyNumber);
            const safeOwner = escapeHtml(item.ownerName);
            layer.bindTooltip(
              `<div style="line-height:1.35">
                <div style="font-weight:600">Survey No. ${safeSurvey}</div>
                <div style="opacity:0.82;font-size:11px">${safeOwner} · ${item.areaAcres} ac</div>
              </div>`,
              {
                sticky: true,
                direction: 'top',
                offset: [0, -8],
                className: 'landtech-tooltip',
              }
            );
            layer.on('click', () => {
              onSelectParcelRef.current?.(item);
            });
          },
        }).addTo(group);

        if (isSelected) {
          const vertices = extractVertices(geo);
          vertices.forEach(([lat, lng], idx) => {
            L.circleMarker([lat, lng], {
              radius: 5,
              color: '#fa1515',
              weight: 2.25,
              fillColor: '#FFFFFF',
              fillOpacity: 1,
            })
              .bindTooltip(
                `Point ${idx + 1} · ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
                {
                  direction: 'top',
                  offset: [0, -7],
                  className: 'landtech-tooltip',
                }
              )
              .addTo(group);
          });
        } else {
          const center = poly.getBounds().getCenter();
          L.circleMarker(center, {
            radius: 6,
            color: '#FFFFFF',
            weight: 2,
            fillColor: '#22c55e',
            fillOpacity: 0.95,
          })
            .bindTooltip(
              `Survey No. ${escapeHtml(item.surveyNumber)} · ${escapeHtml(item.village)}`,
              {
                direction: 'top',
                offset: [0, -8],
                className: 'landtech-tooltip',
              }
            )
            .on('click', () => {
              onSelectParcelRef.current?.(item);
            })
            .addTo(group);
        }
      } else if (
        Number.isFinite(item.latitude) &&
        Number.isFinite(item.longitude)
      ) {
        L.circleMarker([item.latitude, item.longitude], {
          radius: 7,
          color: '#FFFFFF',
          weight: 2,
          fillColor: isSelected ? '#fa1515' : '#22c55e',
          fillOpacity: 1,
        })
          .bindTooltip(
            `Survey No. ${escapeHtml(item.surveyNumber)} · ${escapeHtml(item.ownerName)}`,
            { className: 'landtech-tooltip' }
          )
          .on('click', () => onSelectParcelRef.current?.(item))
          .addTo(group);
      }
    });

    fitFeatures();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsToRender, parcel]);

  const handleSentinelToggle = async () => {
    if (sentinelLoading) return;
    if (sentinelMapName) {
      setShowSentinel((prev) => !prev);
      return;
    }
    try {
      setSentinelLoading(true);
      setSentinelError('');
      const result = await createSentinelMapService(
        '2025-01-01',
        '2025-03-01',
        30,
        { geometry: parcel?.boundaryGeojson ?? null }
      );
      setSentinelMapName(result.mapName);
      setSentinelSource(result.source);
      setSentinelTileUrl(result.tileUrlTemplate ?? null);
      setSentinelDateLabel(result.actualAcquisitionDate);
      setShowSentinel(true);
    } catch (error) {
      setSentinelError(
        error instanceof Error
          ? error.message
          : 'Unable to load Sentinel-2 imagery.'
      );
    } finally {
      setSentinelLoading(false);
    }
  };

  const zoomResolutionLabel =
    basemap === 'streets'
      ? `Zoom ${currentZoom} · OSM Map`
      : currentZoom > nativeZoom
        ? `Zoom ${currentZoom} · Overzoomed from z${nativeZoom} native`
        : `Zoom ${currentZoom} · Native z${Math.min(currentZoom, nativeZoom)}`;

  if (compact) {
    return (
      <div
        className={`relative isolate z-0 w-full overflow-hidden rounded-xl border border-[#E5EAE5] dark:border-[#232F28] ${heightClass}`}
      >
        <div
          ref={containerRef}
          className="relative z-0 h-full w-full"
          aria-label="Interactive satellite parcel map"
        />

        {/* Compact Top-Left: Basemap Switcher + Zoom */}
        <div className="pointer-events-auto absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#E5EAE5] bg-white/95 p-0.5 shadow-sm backdrop-blur-xs dark:border-[#26342C] dark:bg-[#131B17]/95">
            <button
              type="button"
              onClick={() => setBasemap('satellite')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                basemap === 'satellite'
                  ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                  : 'text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0] dark:hover:text-white'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              Satellite
            </button>
            <button
              type="button"
              onClick={() => setBasemap('streets')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                basemap === 'streets'
                  ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                  : 'text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0] dark:hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Map
            </button>
          </div>

          <div className="flex items-center overflow-hidden rounded-lg border border-[#E5EAE5] bg-white/95 shadow-sm backdrop-blur-xs dark:border-[#26342C] dark:bg-[#131B17]/95">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              title="Zoom in"
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center text-[#202923] hover:bg-[#F7F9F6] dark:text-[#ECF2EE] dark:hover:bg-[#1C2721]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              title="Zoom out"
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center border-l border-[#E5EAE5] text-[#202923] hover:bg-[#F7F9F6] dark:border-[#26342C] dark:text-[#ECF2EE] dark:hover:bg-[#1C2721]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={fitFeatures}
              title="Fit parcel bounds"
              aria-label="Fit parcel bounds"
              className="flex h-8 w-8 items-center justify-center border-l border-[#E5EAE5] text-[#174C38] hover:bg-[#EAF3EC] dark:border-[#26342C] dark:text-[#B7D9A8] dark:hover:bg-[#1B3528]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {tilesLoading && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#CFE3D5] bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-[#174C38] shadow-xs backdrop-blur-xs dark:border-[#244D3A] dark:bg-[#131B17]/95 dark:text-[#B7D9A8]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading...
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[#E5EAE5] bg-white dark:border-[#232F28] dark:bg-[#131B17]">
      {/* Dedicated Top Map Control Bar — Flexbox layout prevents any overlap on desktop, tablet, or mobile */}
      <div className="flex flex-col gap-3 border-b border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-3 dark:border-[#232F28] dark:bg-[#18221D] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#E5EAE5] bg-white p-0.5 dark:border-[#26342C] dark:bg-[#131B17]">
            <button
              type="button"
              onClick={() => setBasemap('satellite')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                basemap === 'satellite'
                  ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                  : 'text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0] dark:hover:text-white'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              Satellite
            </button>
            <button
              type="button"
              onClick={() => setBasemap('streets')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                basemap === 'streets'
                  ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                  : 'text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0] dark:hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Map
            </button>
          </div>

          <div className="flex items-center overflow-hidden rounded-lg border border-[#E5EAE5] bg-white dark:border-[#26342C] dark:bg-[#131B17]">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              title="Zoom in"
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center text-[#202923] hover:bg-[#F7F9F6] dark:text-[#ECF2EE] dark:hover:bg-[#1C2721]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              title="Zoom out"
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center border-l border-[#E5EAE5] text-[#202923] hover:bg-[#F7F9F6] dark:border-[#26342C] dark:text-[#ECF2EE] dark:hover:bg-[#1C2721]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={fitFeatures}
              title="Fit parcel bounds"
              aria-label="Fit parcel bounds"
              className="flex h-8 w-8 items-center justify-center border-l border-[#E5EAE5] text-[#174C38] hover:bg-[#EAF3EC] dark:border-[#26342C] dark:text-[#B7D9A8] dark:hover:bg-[#1B3528]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-lg border border-[#E5EAE5] bg-white px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-[#525E57] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#9AA8A0]">
            {zoomResolutionLabel}
          </div>

          {tilesLoading && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#CFE3D5] bg-[#EAF3EC]/70 px-2.5 py-1.5 text-[11px] font-medium text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading imagery...
            </div>
          )}
        </div>

        {/* Sentinel-2 / Archive Overlay Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {showSentinel && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-2.5 py-1 text-[11px] dark:border-[#26342C] dark:bg-[#131B17]">
              {sentinelDateLabel && (
                <span className="font-mono text-[10px] text-[#77827B] dark:text-[#9AA8A0]">
                  {sentinelDateLabel}
                </span>
              )}
              <label
                htmlFor="sentinel-opacity-slider"
                className="text-[#77827B] dark:text-[#8E9C93]"
              >
                Opacity
              </label>
              <input
                id="sentinel-opacity-slider"
                type="range"
                min={0}
                max={100}
                value={sentinelOpacity}
                onChange={(e) => setSentinelOpacity(Number(e.target.value))}
                aria-label="Satellite overlay opacity"
                className="w-20 accent-[#174C38]"
              />
              <strong className="w-8 text-right font-mono tabular-nums text-[#202923] dark:text-[#ECF2EE]">
                {sentinelOpacity}%
              </strong>
            </div>
          )}

          <button
            type="button"
            onClick={handleSentinelToggle}
            disabled={sentinelLoading}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              showSentinel
                ? 'bg-[#174C38] text-white hover:bg-[#123D2D]'
                : 'border border-[#174C38]/30 bg-[#EAF3EC] text-[#174C38] hover:bg-[#DCECE1] dark:border-[#2B5942] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
            }`}
          >
            {sentinelLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading imagery...
              </>
            ) : showSentinel ? (
              <>
                <Check className="h-3.5 w-3.5" />
                {sentinelSource === 'earth-engine'
                  ? 'Sentinel-2 Enabled'
                  : 'Archive Overlay On'}
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Enable Sentinel-2
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline alerts (never overlapping the map canvas or controls) */}
      {(tileWarning || sentinelError) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#F2E0B6] bg-[#FDF6E4] px-4 py-2 text-xs text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {sentinelError ||
              'Some map tiles could not be loaded for this area. Check your connection or switch between Satellite and Map view.'}
          </span>
        </div>
      )}

      {/* Unobstructed, stacking-isolated Satellite Map Canvas */}
      <div className={`relative isolate z-0 w-full overflow-hidden bg-[#0F1713] ${heightClass}`}>
        <div
          ref={containerRef}
          className="relative z-0 h-full w-full"
          aria-label="Interactive satellite parcel map"
        />
      </div>

      {/* Dedicated Bottom Parcel Summary & Legend Strip — cleanly separated from map attribution */}
      <div className="flex flex-col gap-3 border-t border-[#E5EAE5] bg-[#FAFBF9] px-4 py-3 dark:border-[#232F28] dark:bg-[#18221D] md:flex-row md:items-center md:justify-between">
        {parcel ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span className="font-mono font-semibold text-[#174C38] dark:text-[#B7D9A8]">
              Survey No. {parcel.surveyNumber}
            </span>
            <LandTechBadge label={parcel.verificationStatus} />
            <span className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
              {parcel.ownerName}
            </span>
            <span className="text-[#77827B] dark:text-[#9AA8A0]">
              {parcel.village}, {parcel.district}
            </span>
            <span className="tabular-nums font-semibold text-[#202923] dark:text-[#ECF2EE]">
              {parcel.areaAcres.toFixed(2)} acres{' '}
              <span className="font-normal text-[#77827B] dark:text-[#9AA8A0]">
                ({acresToHectares(parcel.areaAcres)} ha)
              </span>
            </span>
          </div>
        ) : (
          <div className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Showing {itemsToRender.length} mapped Karnataka{' '}
            {itemsToRender.length === 1 ? 'parcel' : 'parcels'} · Click any boundary to inspect
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-[#525E57] dark:text-[#9AA8A0]">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-3.5 rounded-[2px] border border-[#fa1515] bg-[#f60901]/25" />
            Selected parcel
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-3.5 rounded-[2px] border border-[#22c55e] bg-[#22c55e]/20" />
            Registered parcel
          </span>
        </div>
      </div>
    </div>
  );
}
