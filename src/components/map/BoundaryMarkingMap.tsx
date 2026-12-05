import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Hand,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  type BoundaryPoint,
  calculateGeodesicLandArea,
  escapeMapHtml,
  isDuplicateBoundaryPoint,
  validateBoundaryPolygon,
} from '../../utils/geospatial';
import {
  AdaptiveSatelliteLayer,
  createSatelliteLabelsLayer,
  createStandardMapLayer,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
} from '../../config/mapLayers';

interface BoundaryMarkingMapProps {
  points: BoundaryPoint[];
  onChangePoints: (next: BoundaryPoint[]) => void;
  /** Optional reference center (e.g., from existing parcel on resurvey) */
  initialCenter?: [number, number];
  initialZoom?: number;
  readOnly?: boolean;
  heightClass?: string;
  /** Optional existing registered boundary to display as a green reference layer */
  referenceBoundaryGeojson?: unknown;
}

const DEFAULT_CENTER: [number, number] = [13.0827, 77.5913];
const DEFAULT_ZOOM = 15;

function makePointId(): string {
  return `pt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createCornerMarkerIcon(
  index: number,
  isSelected: boolean,
  isReadOnly: boolean
): L.DivIcon {
  const size = isSelected ? 30 : 26;
  const bg = isSelected ? '#174C38' : '#fa1515';
  const ring = isSelected
    ? '0 0 0 4px rgba(23, 76, 56, 0.28), 0 2px 6px rgba(0,0,0,0.45)'
    : '0 2px 6px rgba(0,0,0,0.42)';
  const cursor = isReadOnly ? 'default' : 'grab';

  return L.divIcon({
    className: 'landtech-corner-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${bg};
      color:#ffffff;
      border:2.5px solid #ffffff;
      box-shadow:${ring};
      display:flex;
      align-items:center;
      justify-content:center;
      font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
      font-size:12px;
      font-weight:700;
      line-height:1;
      cursor:${cursor};
      user-select:none;
      transition:transform 120ms ease;
    ">${index + 1}</div>`,
  });
}

export function BoundaryMarkingMap({
  points,
  onChangePoints,
  initialCenter = DEFAULT_CENTER,
  initialZoom = DEFAULT_ZOOM,
  readOnly = false,
  heightClass = 'h-[440px]',
  referenceBoundaryGeojson = null,
}: BoundaryMarkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseSatRef = useRef<L.GridLayer | null>(null);
  const baseLabelsRef = useRef<L.TileLayer | null>(null);
  const baseStreetRef = useRef<L.TileLayer | null>(null);
  const referenceLayerRef = useRef<L.GeoJSON | null>(null);
  const polygonLayerRef = useRef<L.Polygon | null>(null);
  const polylineLayerRef = useRef<L.Polyline | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [interactionMode, setInteractionMode] = useState<'mark' | 'pan'>('mark');
  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [showLabels, setShowLabels] = useState(true);
  const [currentZoom, setCurrentZoom] = useState(initialZoom);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [nativeSatZoom, setNativeSatZoom] = useState(18);

  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);
  const [history, setHistory] = useState<BoundaryPoint[][]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [mapNotice, setMapNotice] = useState<string>('');

  // Live area override during drag for zero-lag numeric feedback
  const [dragPreviewPoints, setDragPreviewPoints] = useState<BoundaryPoint[] | null>(null);

  // Location search state
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);

  // Keep refs synchronized for Leaflet event handlers without recreating map
  const pointsRef = useRef<BoundaryPoint[]>(points);
  pointsRef.current = points;
  const modeRef = useRef<'mark' | 'pan'>(interactionMode);
  modeRef.current = interactionMode;
  const insertAfterRef = useRef<number | null>(insertAfterIndex);
  insertAfterRef.current = insertAfterIndex;
  const readOnlyRef = useRef<boolean>(readOnly);
  readOnlyRef.current = readOnly;

  const commitPoints = useCallback(
    (next: BoundaryPoint[], saveHistory = true) => {
      if (saveHistory) {
        setHistory((prev) => [...prev.slice(-24), pointsRef.current]);
      }
      setConfirmClearAll(false);
      onChangePoints(next);
    },
    [onChangePoints]
  );

  const commitPointsRef = useRef(commitPoints);
  commitPointsRef.current = commitPoints;

  const activePoints = dragPreviewPoints ?? points;
  const validation = useMemo(
    () => validateBoundaryPolygon(activePoints),
    [activePoints]
  );
  const area = useMemo(
    () =>
      activePoints.length >= 3 && !validation.selfIntersects
        ? calculateGeodesicLandArea(activePoints)
        : calculateGeodesicLandArea([]),
    [activePoints, validation.selfIntersects]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomControl: true,
      doubleClickZoom: false,
    });

    const satLayer = new AdaptiveSatelliteLayer({
      onLoadingChange: setTilesLoading,
      onNativeZoomDetected: setNativeSatZoom,
      onTileFailure: setTileError,
    }).addTo(map);

    const labelsLayer = createSatelliteLabelsLayer(0.9).addTo(map);

    const streetLayer = createStandardMapLayer({
      onLoadingChange: setTilesLoading,
      onTileFailure: setTileError,
    });

    const markersGroup = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    map.on('click', (evt: L.LeafletMouseEvent) => {
      if (readOnlyRef.current || modeRef.current !== 'mark') return;

      const candidate = {
        lat: Number(evt.latlng.lat.toFixed(6)),
        lng: Number(evt.latlng.lng.toFixed(6)),
      };

      const current = pointsRef.current;
      if (isDuplicateBoundaryPoint(candidate, current)) {
        setMapNotice(
          'That corner is too close to an existing point. Zoom in or click a distinct corner.'
        );
        return;
      }

      setMapNotice('');
      const newPoint: BoundaryPoint = {
        id: makePointId(),
        lat: candidate.lat,
        lng: candidate.lng,
      };

      const insertIdx = insertAfterRef.current;
      let next: BoundaryPoint[];
      if (insertIdx !== null && insertIdx >= 0 && insertIdx < current.length) {
        next = [
          ...current.slice(0, insertIdx + 1),
          newPoint,
          ...current.slice(insertIdx + 1),
        ];
        setInsertAfterIndex(null);
      } else {
        next = [...current, newPoint];
      }

      setSelectedPointId(newPoint.id);
      commitPointsRef.current(next, true);
    });

    mapRef.current = map;
    baseSatRef.current = satLayer;
    baseLabelsRef.current = labelsLayer;
    baseStreetRef.current = streetLayer;
    markersLayerRef.current = markersGroup;

    // Ensure crisp tile layout when revealed inside expanding panels
    window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      map.remove();
      mapRef.current = null;
      baseSatRef.current = null;
      baseLabelsRef.current = null;
      baseStreetRef.current = null;
      referenceLayerRef.current = null;
      polygonLayerRef.current = null;
      polylineLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [initialCenter, initialZoom]);

  // Toggle base layers cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !baseSatRef.current || !baseLabelsRef.current || !baseStreetRef.current) {
      return;
    }

    setTileError(false);

    if (baseLayer === 'satellite') {
      if (map.hasLayer(baseStreetRef.current)) map.removeLayer(baseStreetRef.current);
      if (!map.hasLayer(baseSatRef.current)) baseSatRef.current.addTo(map);
      baseSatRef.current.bringToBack();
      if (showLabels) {
        if (!map.hasLayer(baseLabelsRef.current)) baseLabelsRef.current.addTo(map);
      } else if (map.hasLayer(baseLabelsRef.current)) {
        map.removeLayer(baseLabelsRef.current);
      }
    } else {
      if (map.hasLayer(baseSatRef.current)) map.removeLayer(baseSatRef.current);
      if (map.hasLayer(baseLabelsRef.current)) map.removeLayer(baseLabelsRef.current);
      if (!map.hasLayer(baseStreetRef.current)) baseStreetRef.current.addTo(map);
      baseStreetRef.current.bringToBack();
    }
  }, [baseLayer, showLabels]);

  // Optional green reference boundary (e.g., existing parcel during resurvey)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (referenceLayerRef.current) {
      map.removeLayer(referenceLayerRef.current);
      referenceLayerRef.current = null;
    }

    if (referenceBoundaryGeojson) {
      try {
        const layer = L.geoJSON(referenceBoundaryGeojson as GeoJSON.GeoJsonObject, {
          style: {
            color: '#22c55e',
            weight: 2,
            dashArray: '5, 5',
            fillColor: '#22c55e',
            fillOpacity: 0.14,
          },
          interactive: false,
        }).addTo(map);
        referenceLayerRef.current = layer;

        if (pointsRef.current.length === 0) {
          const bounds = layer.getBounds();
          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [48, 48], maxZoom: 18 });
          }
        }
      } catch {
        // Ignore malformed optional reference geojson
      }
    }
  }, [referenceBoundaryGeojson]);

  // Sync polygon, polyline, and numbered draggable markers whenever points or selection change
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    if (polygonLayerRef.current) {
      map.removeLayer(polygonLayerRef.current);
      polygonLayerRef.current = null;
    }
    if (polylineLayerRef.current) {
      map.removeLayer(polylineLayerRef.current);
      polylineLayerRef.current = null;
    }
    markersGroup.clearLayers();

    const latLngs: L.LatLngExpression[] = points.map((p) => [p.lat, p.lng]);

    if (points.length >= 3) {
      const invalidSelf = validateBoundaryPolygon(points).selfIntersects;
      const poly = L.polygon(latLngs, {
        color: invalidSelf ? '#d97706' : '#fa1515',
        weight: 2.8,
        dashArray: invalidSelf ? '6, 6' : undefined,
        fillColor: invalidSelf ? '#f59e0b' : '#f60901',
        fillOpacity: 0.25,
        interactive: false,
      }).addTo(map);
      polygonLayerRef.current = poly;
    } else if (points.length === 2) {
      const line = L.polyline(latLngs, {
        color: '#fa1515',
        weight: 2.8,
        dashArray: '6, 5',
        interactive: false,
      }).addTo(map);
      polylineLayerRef.current = line;
    }

    points.forEach((pt, idx) => {
      const isSelected = pt.id === selectedPointId;
      const marker = L.marker([pt.lat, pt.lng], {
        icon: createCornerMarkerIcon(idx, isSelected, readOnly),
        draggable: !readOnly,
        zIndexOffset: isSelected ? 500 : 100 + idx,
      });

      marker.bindTooltip(
        `<div style="font-size:11px;line-height:1.35;"><strong>Corner ${idx + 1}</strong><br/>${escapeMapHtml(
          `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`
        )}${readOnly ? '' : '<br/><span style="opacity:0.75;">Drag to move · Click to select</span>'}</div>`,
        { direction: 'top', offset: [0, -14] }
      );

      marker.on('click', (evt) => {
        L.DomEvent.stopPropagation(evt);
        setSelectedPointId(pt.id);
      });

      if (!readOnly) {
        marker.on('drag', (evt) => {
          const moved = (evt.target as L.Marker).getLatLng();
          const updated = pointsRef.current.map((item) =>
            item.id === pt.id
              ? {
                  ...item,
                  lat: Number(moved.lat.toFixed(6)),
                  lng: Number(moved.lng.toFixed(6)),
                }
              : item
          );
          const nextLatLngs = updated.map((p) => [p.lat, p.lng] as L.LatLngTuple);
          if (polygonLayerRef.current && nextLatLngs.length >= 3) {
            polygonLayerRef.current.setLatLngs(nextLatLngs);
          } else if (polylineLayerRef.current && nextLatLngs.length === 2) {
            polylineLayerRef.current.setLatLngs(nextLatLngs);
          }
          setDragPreviewPoints(updated);
        });

        marker.on('dragend', (evt) => {
          const moved = (evt.target as L.Marker).getLatLng();
          const candidate = {
            lat: Number(moved.lat.toFixed(6)),
            lng: Number(moved.lng.toFixed(6)),
          };
          setDragPreviewPoints(null);

          if (isDuplicateBoundaryPoint(candidate, pointsRef.current, idx)) {
            setMapNotice('Corner cannot be placed directly on top of another corner.');
            marker.setLatLng([pt.lat, pt.lng]);
            return;
          }

          setMapNotice('');
          const updated = pointsRef.current.map((item) =>
            item.id === pt.id
              ? { ...item, lat: candidate.lat, lng: candidate.lng }
              : item
          );
          setSelectedPointId(pt.id);
          commitPointsRef.current(updated, true);
        });
      }

      markersGroup.addLayer(marker);
    });

    if (readOnly && points.length >= 3 && polygonLayerRef.current) {
      const bounds = polygonLayerRef.current.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 19 });
      }
    }
  }, [points, selectedPointId, readOnly]);

  // Cursor hint on map container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = !readOnly && interactionMode === 'mark' ? 'crosshair' : 'grab';
  }, [interactionMode, readOnly]);

  const handleDeleteSinglePoint = (pointId: string) => {
    const idx = points.findIndex((p) => p.id === pointId);
    if (idx === -1) return;
    const next = points.filter((p) => p.id !== pointId);
    commitPoints(next, true);
    if (selectedPointId === pointId) {
      setSelectedPointId(next[Math.min(idx, next.length - 1)]?.id ?? null);
    }
    setInsertAfterIndex(null);
    setMapNotice(`Removed Corner ${idx + 1}. Remaining points reconnected automatically.`);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setConfirmClearAll(false);
    setInsertAfterIndex(null);
    setMapNotice('Undid last boundary change.');
    onChangePoints(previous);
  };

  const handleConfirmClearAll = () => {
    if (points.length === 0) return;
    commitPoints([], true);
    setSelectedPointId(null);
    setInsertAfterIndex(null);
    setConfirmClearAll(false);
    setMapNotice('Cleared all boundary points. You can Undo to restore them.');
  };

  const handleFocusPoint = (pt: BoundaryPoint) => {
    setSelectedPointId(pt.id);
    if (mapRef.current) {
      mapRef.current.panTo([pt.lat, pt.lng], { animate: true });
    }
  };

  const handlePlaceSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q || !mapRef.current) return;

    setSearchingPlace(true);
    setMapNotice('');
    try {
      const queryWithContext = q.toLowerCase().includes('india')
        ? q
        : `${q}, Karnataka, India`;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          queryWithContext
        )}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Geocoder unavailable');
      const data = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
      }>;
      if (data.length > 0) {
        const lat = Number(data[0].lat);
        const lng = Number(data[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          mapRef.current.setView([lat, lng], 17, { animate: true });
          setMapNotice(`Centered satellite map on ${data[0].display_name.split(',')[0]}.`);
        }
      } else {
        setMapNotice(`Could not locate "${q}". Pan or zoom directly to your agricultural land.`);
      }
    } catch {
      setMapNotice('Location search is temporarily unavailable. Pan and zoom to locate your parcel.');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation || !mapRef.current) {
      setMapNotice('GPS location is not supported in this browser.');
      return;
    }
    setLocatingGps(true);
    setMapNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        mapRef.current?.setView(
          [pos.coords.latitude, pos.coords.longitude],
          18,
          { animate: true }
        );
        setMapNotice('Centered on your current GPS location.');
      },
      () => {
        setLocatingGps(false);
        setMapNotice('Location permission denied. Pan or search for your village instead.');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const selectedIndex = points.findIndex((p) => p.id === selectedPointId);
  const selectedPoint = selectedIndex >= 0 ? points[selectedIndex] : null;

  return (
    <div className="space-y-3.5">
      {/* Top Map Toolbar (hidden in readOnly preview mode except layer switcher) */}
      {!readOnly && (
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Place / Village search bar */}
          <form onSubmit={handlePlaceSearch} className="flex flex-1 items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#77827B]" />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                placeholder="Jump to village, hobli, or taluk on satellite map..."
                className="h-9 w-full rounded-lg border border-[#E5EAE5] bg-white pr-3 pl-8 text-xs text-[#202923] placeholder:text-[#77827B] focus:border-[#174C38] focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
              />
            </div>
            <button
              type="submit"
              disabled={searchingPlace}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] whitespace-nowrap"
            >
              {searchingPlace ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
              )}
              Locate
            </button>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locatingGps}
              title="Center map on your current GPS location"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs font-medium text-[#525E57] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#A4B3AA] whitespace-nowrap"
            >
              {locatingGps ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LocateFixed className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">My GPS</span>
            </button>
          </form>

          {/* Interaction Mode + Undo / Clear Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-0.5 dark:border-[#26342C] dark:bg-[#18221D]">
              <button
                type="button"
                onClick={() => setInteractionMode('mark')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  interactionMode === 'mark'
                    ? 'bg-[#174C38] text-white'
                    : 'text-[#525E57] hover:text-[#202923] dark:text-[#A4B3AA]'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Mark Corners
              </button>
              <button
                type="button"
                onClick={() => {
                  setInteractionMode('pan');
                  setInsertAfterIndex(null);
                }}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  interactionMode === 'pan'
                    ? 'bg-[#174C38] text-white'
                    : 'text-[#525E57] hover:text-[#202923] dark:text-[#A4B3AA]'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                Pan Map
              </button>
            </div>

            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo last point addition, move, or deletion"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </button>

            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              disabled={points.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F7C9C6] bg-[#FDECEC]/65 px-3 text-xs font-semibold text-[#B42318] transition-colors hover:bg-[#FDECEC] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#592424] dark:bg-[#381818]/60 dark:text-[#FCA5A5]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All
            </button>
          </div>
        </div>
      )}

      {/* Clear All Inline Confirmation Banner (distinct from single-point delete) */}
      {!readOnly && confirmClearAll && points.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-4 py-2.5 text-xs text-[#8A1B12] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
        >
          <span>
            <strong>Clear entire land boundary?</strong> This will remove all {points.length}{' '}
            marked corner points. (To remove just one mistake, use the individual Delete button next to that point.)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearAll(false)}
              className="rounded-md border border-[#E5EAE5] bg-white px-2.5 py-1 font-semibold text-[#202923] hover:bg-[#F7F9F6] dark:border-[#34473C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClearAll}
              className="rounded-md bg-[#B42318] px-3 py-1 font-semibold text-white hover:bg-[#911C13]"
            >
              Confirm Clear All
            </button>
          </div>
        </div>
      )}

      {/* Insert-after-corner instruction banner */}
      {!readOnly && insertAfterIndex !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CFE3D5] bg-[#EAF3EC] px-3.5 py-2 text-xs text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
          <span>
            Click or tap anywhere on the satellite map to insert a new corner right after{' '}
            <strong>Corner {insertAfterIndex + 1}</strong>.
          </span>
          <button
            type="button"
            onClick={() => setInsertAfterIndex(null)}
            className="font-semibold underline"
          >
            Cancel insert
          </button>
        </div>
      )}

      {/* Main Split: Satellite Map Canvas + Individual Point Manager */}
      <div className={`grid grid-cols-1 gap-4 ${readOnly ? '' : 'xl:grid-cols-12'}`}>
        {/* Satellite Map */}
        <div className={readOnly ? 'w-full' : 'xl:col-span-8'}>
          <div className="relative isolate z-0 overflow-hidden rounded-xl border border-[#E5EAE5] bg-[#0F1713] dark:border-[#232F28]">
            <div ref={containerRef} className={`relative z-0 ${heightClass} w-full`} />

            {/* Top-right basemap controls */}
            <div className="pointer-events-auto absolute top-3 right-3 z-10 flex items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-black/15 bg-white/95 p-0.5 shadow-sm backdrop-blur-sm dark:border-white/15 dark:bg-[#131B17]/95">
                <button
                  type="button"
                  onClick={() => setBaseLayer('satellite')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    baseLayer === 'satellite'
                      ? 'bg-[#174C38] text-white'
                      : 'text-[#525E57] hover:text-[#202923] dark:text-[#A4B3AA]'
                  }`}
                >
                  Satellite
                </button>
                <button
                  type="button"
                  onClick={() => setBaseLayer('street')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    baseLayer === 'street'
                      ? 'bg-[#174C38] text-white'
                      : 'text-[#525E57] hover:text-[#202923] dark:text-[#A4B3AA]'
                  }`}
                >
                  Map
                </button>
              </div>

              {baseLayer === 'satellite' && (
                <button
                  type="button"
                  onClick={() => setShowLabels((v) => !v)}
                  title="Toggle place labels"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold shadow-sm backdrop-blur-sm transition-colors ${
                    showLabels
                      ? 'border-[#174C38] bg-[#174C38] text-white'
                      : 'border-black/15 bg-white/95 text-[#525E57] dark:border-white/15 dark:bg-[#131B17]/95 dark:text-[#A4B3AA]'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Labels
                </button>
              )}
            </div>

            {/* Live tile loading / fallback status badge */}
            {(tilesLoading || tileError) && (
              <div className="pointer-events-none absolute top-3 left-14 z-10 flex items-center gap-1.5">
                {tilesLoading && (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                    <Loader2 className="h-3 w-3 animate-spin text-[#B7D9A8]" />
                    Loading imagery...
                  </span>
                )}
                {tileError && !tilesLoading && (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#8A1B12]/90 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                    Some map tiles could not load — switch to{' '}
                    {baseLayer === 'satellite' ? 'Map' : 'Satellite'}.
                  </span>
                )}
              </div>
            )}

            {/* Bottom-left live mode & zoom overlay */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-150px)] flex-wrap items-center gap-1.5">
              {!readOnly && (
                <span className="rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                  {interactionMode === 'mark'
                    ? 'Tap/click corners to mark · Drag any number to adjust'
                    : 'Pan mode active — drag freely without placing corners'}
                </span>
              )}
              <span className="rounded-md bg-black/75 px-2 py-1 font-mono text-[11px] text-white/90 backdrop-blur-sm">
                Zoom {currentZoom} ·{' '}
                {baseLayer === 'satellite'
                  ? currentZoom > nativeSatZoom
                    ? `Overzoomed from z${nativeSatZoom} native`
                    : `Native z${Math.min(currentZoom, nativeSatZoom)}`
                  : 'OSM Map'}
              </span>
            </div>

            {/* Selected point quick-action floating bar (Edit mode) */}
            {!readOnly && selectedPoint && (
              <div className="pointer-events-auto absolute right-3 bottom-7 z-10 flex items-center gap-2 rounded-lg border border-black/15 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-md backdrop-blur-sm dark:border-white/15 dark:bg-[#131B17]/95">
                <span className="font-mono font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                  Corner {selectedIndex + 1}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInteractionMode('mark');
                    setInsertAfterIndex(selectedIndex);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#EAF3EC] px-2 py-0.5 font-semibold text-[#174C38] hover:bg-[#D7E9DC] dark:bg-[#1B3528] dark:text-[#B7D9A8]"
                >
                  <Plus className="h-3 w-3" />
                  Insert After
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSinglePoint(selectedPoint.id)}
                  className="inline-flex items-center gap-1 rounded bg-[#FDECEC] px-2 py-0.5 font-semibold text-[#B42318] hover:bg-[#FAD6D4] dark:bg-[#381818] dark:text-[#FCA5A5]"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete Point
                </button>
              </div>
            )}
          </div>

          {/* Live Area & Geometry Readout Strip */}
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]">
                Calculated Area (Acres)
              </p>
              <p className="mt-0.5 font-display text-base font-bold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
                {area.acres > 0 ? `${area.acres.toFixed(3)} ac` : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]">
                Acres & Guntas
              </p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-[#202923] dark:text-[#ECF2EE]">
                {area.acres > 0 ? area.formattedAcresGuntas : 'Mark 3+ corners'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]">
                Hectares / Perimeter
              </p>
              <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#202923] dark:text-[#ECF2EE]">
                {area.acres > 0
                  ? `${area.hectares.toFixed(2)} ha · ${area.perimeterMeters} m`
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]">
                Geometry (EPSG:4326)
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold">
                {validation.valid ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#174C38] dark:text-[#B7D9A8]" />
                    <span className="text-[#174C38] dark:text-[#B7D9A8]">
                      Valid ({points.length} pts)
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B45309] dark:text-[#F4CB73]" />
                    <span className="text-[#8A5A00] dark:text-[#F4CB73]">
                      {validation.selfIntersects
                        ? 'Crossed lines'
                        : `${points.length}/3+ corners`}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Geometry / feedback notices */}
          {(mapNotice || (!validation.valid && points.length >= 3)) && (
            <div
              className={`mt-2.5 flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs ${
                validation.selfIntersects
                  ? 'border-[#F2E0B6] bg-[#FDF6E4] text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]'
                  : 'border-[#E5EAE5] bg-[#FAFBF9] text-[#525E57] dark:border-[#232F28] dark:bg-[#18221D] dark:text-[#A4B3AA]'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {!validation.valid && points.length >= 3
                  ? validation.reason
                  : mapNotice}
              </span>
            </div>
          )}
        </div>

        {/* Side Panel: Individual Boundary Points List & Per-Point Editing */}
        {!readOnly && (
          <div className="flex flex-col rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] dark:border-[#232F28] dark:bg-[#18221D] xl:col-span-4">
            <div className="flex items-center justify-between border-b border-[#E5EAE5] px-4 py-3 dark:border-[#232F28]">
              <div>
                <h4 className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Marked Boundary Points
                </h4>
                <p className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Click a point to highlight · Delete or drag any single corner
                </p>
              </div>
              <span className="rounded-md bg-[#EAF3EC] px-2 py-0.5 font-mono text-xs font-semibold text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
                {points.length}
              </span>
            </div>

            <div className="max-h-[385px] flex-1 overflow-y-auto p-3">
              {points.length === 0 ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-[#D5DDD7] bg-white/70 px-4 py-8 text-center dark:border-[#2C3A32] dark:bg-[#131B17]/60">
                  <Crosshair className="h-6 w-6 text-[#8BAF96]" />
                  <p className="mt-2.5 text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    No boundary points marked yet
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
                    Zoom into your land parcel on the satellite map and click each corner in order (clockwise or counter-clockwise). Mark at least 3 corners (4 corners recommended for rectangular plots).
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {points.map((pt, idx) => {
                    const isSelected = pt.id === selectedPointId;
                    return (
                      <li
                        key={pt.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                          isSelected
                            ? 'border-[#174C38] bg-[#EAF3EC]/70 dark:border-[#8BAF96] dark:bg-[#1A2E23]'
                            : 'border-[#E5EAE5] bg-white hover:border-[#C5D2C8] dark:border-[#26342C] dark:bg-[#131B17]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleFocusPoint(pt)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold text-white ${
                              isSelected ? 'bg-[#174C38]' : 'bg-[#fa1515]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                              Corner {idx + 1}
                            </p>
                            <p className="truncate font-mono text-[11px] tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                              {pt.lat.toFixed(6)}, {pt.lng.toFixed(6)}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setInteractionMode('mark');
                              setSelectedPointId(pt.id);
                              setInsertAfterIndex(idx);
                            }}
                            title={`Insert a new corner after Corner ${idx + 1}`}
                            aria-label={`Insert a new corner after Corner ${idx + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E5EAE5] bg-[#FAFBF9] text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSinglePoint(pt.id)}
                            title={`Delete only Corner ${idx + 1}`}
                            aria-label={`Delete Corner ${idx + 1}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#F7C9C6] bg-[#FDECEC]/70 px-2 text-[11px] font-semibold text-[#B42318] transition-colors hover:bg-[#FDECEC] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Helpful legend footer */}
            <div className="border-t border-[#E5EAE5] px-4 py-2.5 text-[11px] text-[#77827B] dark:border-[#232F28] dark:text-[#9AA8A0]">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm border border-[#fa1515]"
                  style={{ backgroundColor: 'rgba(246, 9, 1, 0.25)' }}
                />
                <span>Marked land boundary (WGS84 / EPSG:4326)</span>
              </div>
              {Boolean(referenceBoundaryGeojson) && (
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm border border-[#22c55e]"
                    style={{ backgroundColor: 'rgba(34, 197, 94, 0.18)' }}
                  />
                  <span>Existing registered parcel boundary</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
