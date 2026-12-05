import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Maximize2,
} from 'lucide-react';
import type {
  AdminBoundaryRevision,
  BoundaryCoordinateRecord,
  LandParcelRecord,
  SurveyApplicationRecord,
} from '../../types';
import {
  escapeMapHtml,
  extractPolygonRingFromGeoJson,
  polygonsOverlap,
} from '../../utils/geospatial';
import {
  AdaptiveSatelliteLayer,
  createSatelliteLabelsLayer,
  createStandardMapLayer,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
} from '../../config/mapLayers';

interface AdminVerificationMapProps {
  application: SurveyApplicationRecord;
  registeredParcels: LandParcelRecord[];
  latestRevision?: AdminBoundaryRevision | null;
  heightClass?: string;
}

function createPointIcon(index: number, color: string): L.DivIcon {
  return L.divIcon({
    className: 'landtech-admin-corner-marker',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="
      width:24px;
      height:24px;
      border-radius:9999px;
      background:${color};
      color:#ffffff;
      border:2px solid #ffffff;
      box-shadow:0 2px 5px rgba(0,0,0,0.45);
      display:flex;
      align-items:center;
      justify-content:center;
      font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
      font-size:11px;
      font-weight:700;
    ">${index}</div>`,
  });
}

function getApplicationPoints(
  application: SurveyApplicationRecord
): BoundaryCoordinateRecord[] {
  if (application.boundary_points && application.boundary_points.length >= 3) {
    return application.boundary_points;
  }
  const fromGeo = extractPolygonRingFromGeoJson(application.boundary_geojson);
  return fromGeo.map((pt, idx) => ({
    index: idx + 1,
    lat: pt.lat,
    lng: pt.lng,
  }));
}

export function AdminVerificationMap({
  application,
  registeredParcels,
  latestRevision = null,
  heightClass = 'h-[480px]',
}: AdminVerificationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const satLayerRef = useRef<L.GridLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);

  const submittedGroupRef = useRef<L.LayerGroup | null>(null);
  const revisionGroupRef = useRef<L.LayerGroup | null>(null);
  const registeredGroupRef = useRef<L.LayerGroup | null>(null);
  const submittedBoundsRef = useRef<L.LatLngBounds | null>(null);

  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [showPlaceLabels, setShowPlaceLabels] = useState(true);
  const [showSubmittedLayer, setShowSubmittedLayer] = useState(true);
  const [showRevisionLayer, setShowRevisionLayer] = useState(true);
  const [showRegisteredLayer, setShowRegisteredLayer] = useState(true);
  const [showCornerMarkers, setShowCornerMarkers] = useState(true);
  const [currentZoom, setCurrentZoom] = useState(17);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [nativeSatZoom, setNativeSatZoom] = useState(18);

  const submittedPoints = useMemo(
    () => getApplicationPoints(application),
    [application]
  );

  // Detect genuine geometric overlap with existing registered parcels
  const overlappingParcels = useMemo(() => {
    const activeRing =
      latestRevision?.boundary_points && latestRevision.boundary_points.length >= 3
        ? latestRevision.boundary_points
        : submittedPoints;
    if (activeRing.length < 3) return [];

    return registeredParcels.filter((parcel) => {
      // Do not flag the parcel itself if this is a resurvey of that exact parcel
      if (application.parcel_id && parcel.id === application.parcel_id) {
        return false;
      }
      const parcelRing = extractPolygonRingFromGeoJson(parcel.boundaryGeojson);
      if (parcelRing.length < 3) return false;
      return polygonsOverlap(activeRing, parcelRing);
    });
  }, [
    application.parcel_id,
    latestRevision?.boundary_points,
    registeredParcels,
    submittedPoints,
  ]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      submittedPoints.length > 0
        ? [submittedPoints[0].lat, submittedPoints[0].lng]
        : [13.0827, 77.5913];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 17,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomControl: true,
    });

    const sat = new AdaptiveSatelliteLayer({
      onLoadingChange: setTilesLoading,
      onNativeZoomDetected: setNativeSatZoom,
      onTileFailure: setTileError,
    }).addTo(map);

    const labels = createSatelliteLabelsLayer(0.9).addTo(map);

    const street = createStandardMapLayer({
      onLoadingChange: setTilesLoading,
      onTileFailure: setTileError,
    });

    const regGroup = L.layerGroup().addTo(map);
    const subGroup = L.layerGroup().addTo(map);
    const revGroup = L.layerGroup().addTo(map);

    map.on('zoomend', () => setCurrentZoom(map.getZoom()));

    mapRef.current = map;
    satLayerRef.current = sat;
    labelsLayerRef.current = labels;
    streetLayerRef.current = street;
    registeredGroupRef.current = regGroup;
    submittedGroupRef.current = subGroup;
    revisionGroupRef.current = revGroup;

    window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      satLayerRef.current = null;
      labelsLayerRef.current = null;
      streetLayerRef.current = null;
      registeredGroupRef.current = null;
      submittedGroupRef.current = null;
      revisionGroupRef.current = null;
    };
  }, []);

  // Base layer switching
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !satLayerRef.current || !labelsLayerRef.current || !streetLayerRef.current) {
      return;
    }

    setTileError(false);

    if (baseLayer === 'satellite') {
      if (map.hasLayer(streetLayerRef.current)) map.removeLayer(streetLayerRef.current);
      if (!map.hasLayer(satLayerRef.current)) satLayerRef.current.addTo(map);
      satLayerRef.current.bringToBack();
      if (showPlaceLabels) {
        if (!map.hasLayer(labelsLayerRef.current)) labelsLayerRef.current.addTo(map);
      } else if (map.hasLayer(labelsLayerRef.current)) {
        map.removeLayer(labelsLayerRef.current);
      }
    } else {
      if (map.hasLayer(satLayerRef.current)) map.removeLayer(satLayerRef.current);
      if (map.hasLayer(labelsLayerRef.current)) map.removeLayer(labelsLayerRef.current);
      if (!map.hasLayer(streetLayerRef.current)) streetLayerRef.current.addTo(map);
      streetLayerRef.current.bringToBack();
    }
  }, [baseLayer, showPlaceLabels]);

  // Render Registered Parcels Layer (green #22c55e)
  useEffect(() => {
    const group = registeredGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showRegisteredLayer) return;

    registeredParcels.forEach((parcel) => {
      if (!parcel.boundaryGeojson) return;
      const isOverlapping = overlappingParcels.some((p) => p.id === parcel.id);
      try {
        const layer = L.geoJSON(parcel.boundaryGeojson as GeoJSON.GeoJsonObject, {
          style: {
            color: isOverlapping ? '#d97706' : '#22c55e',
            weight: isOverlapping ? 2.8 : 1.8,
            dashArray: isOverlapping ? '5, 4' : undefined,
            fillColor: isOverlapping ? '#f59e0b' : '#22c55e',
            fillOpacity: isOverlapping ? 0.24 : 0.18,
          },
        });
        layer.bindTooltip(
          `<div style="font-size:11px;line-height:1.35;"><strong>Registered Survey No. ${escapeMapHtml(
            parcel.surveyNumber
          )}</strong><br/>${escapeMapHtml(parcel.ownerName)} · ${escapeMapHtml(
            parcel.village
          )} (${parcel.areaAcres.toFixed(2)} ac)${
            isOverlapping
              ? '<br/><span style="color:#d97706;font-weight:700;">Overlaps applicant boundary</span>'
              : ''
          }</div>`,
          { sticky: true }
        );
        group.addLayer(layer);
      } catch {
        // Skip invalid parcel geojson
      }
    });
  }, [overlappingParcels, registeredParcels, showRegisteredLayer]);

  // Render Applicant-Submitted Boundary Layer (#fa1515 / #f60901 @ 0.25) & FIT EXACT BOUNDS
  useEffect(() => {
    const map = mapRef.current;
    const group = submittedGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    submittedBoundsRef.current = null;

    if (submittedPoints.length >= 3) {
      const latLngs: L.LatLngExpression[] = submittedPoints.map((p) => [
        p.lat,
        p.lng,
      ]);
      const poly = L.polygon(latLngs, {
        color: '#fa1515',
        weight: 3,
        fillColor: '#f60901',
        fillOpacity: 0.25,
      });

      const bounds = poly.getBounds();
      if (bounds.isValid()) {
        submittedBoundsRef.current = bounds;
      }

      if (showSubmittedLayer) {
        poly.bindTooltip(
          `<div style="font-size:11px;line-height:1.35;"><strong>Applicant Submitted Boundary</strong><br/>Application ${escapeMapHtml(
            application.application_number
          )} · Survey No. ${escapeMapHtml(application.survey_number)}</div>`,
          { sticky: true }
        );
        group.addLayer(poly);

        if (showCornerMarkers) {
          submittedPoints.forEach((pt, idx) => {
            const marker = L.marker([pt.lat, pt.lng], {
              icon: createPointIcon(pt.index || idx + 1, '#fa1515'),
            });
            marker.bindTooltip(
              `<div style="font-size:11px;line-height:1.35;"><strong>Submitted Point ${
                pt.index || idx + 1
              }</strong><br/>Lat: ${escapeMapHtml(pt.lat.toFixed(6))}<br/>Lng: ${escapeMapHtml(
                pt.lng.toFixed(6)
              )}</div>`,
              { direction: 'top', offset: [0, -12] }
            );
            group.addLayer(marker);
          });
        }
      }
    }
  }, [application, showCornerMarkers, showSubmittedLayer, submittedPoints]);

  // Render Admin Boundary Revision Layer (#2563eb blue dashed) if present
  useEffect(() => {
    const group = revisionGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!showRevisionLayer || !latestRevision || latestRevision.boundary_points.length < 3) {
      return;
    }

    const latLngs: L.LatLngExpression[] = latestRevision.boundary_points.map(
      (p) => [p.lat, p.lng]
    );
    const poly = L.polygon(latLngs, {
      color: '#2563eb',
      weight: 3,
      dashArray: '7, 5',
      fillColor: '#3b82f6',
      fillOpacity: 0.16,
    });
    poly.bindTooltip(
      `<div style="font-size:11px;line-height:1.35;"><strong>Admin Revision #${
        latestRevision.revision_number
      }</strong><br/>By ${escapeMapHtml(
        latestRevision.admin_name
      )} · ${latestRevision.calculated_area_acres.toFixed(3)} ac</div>`,
      { sticky: true }
    );
    group.addLayer(poly);

    if (showCornerMarkers) {
      latestRevision.boundary_points.forEach((pt, idx) => {
        const marker = L.marker([pt.lat, pt.lng], {
          icon: createPointIcon(pt.index || idx + 1, '#2563eb'),
        });
        marker.bindTooltip(
          `<div style="font-size:11px;"><strong>Revision Point ${
            pt.index || idx + 1
          }</strong><br/>${escapeMapHtml(pt.lat.toFixed(6))}, ${escapeMapHtml(
            pt.lng.toFixed(6)
          )}</div>`,
          { direction: 'top', offset: [0, -12] }
        );
        group.addLayer(marker);
      });
    }
  }, [latestRevision, showCornerMarkers, showRevisionLayer]);

  // ALWAYS auto-zoom & fit directly to the selected application's exact coordinates when application changes!
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (submittedBoundsRef.current && submittedBoundsRef.current.isValid()) {
        map.fitBounds(submittedBoundsRef.current, {
          padding: [56, 56],
          maxZoom: 19,
          animate: true,
        });
      } else if (submittedPoints.length > 0) {
        map.setView([submittedPoints[0].lat, submittedPoints[0].lng], 18, {
          animate: true,
        });
      }
    }, 80);

    return () => window.clearTimeout(timer);
  }, [application.id, submittedPoints]);

  const handleFitSubmitted = () => {
    if (mapRef.current && submittedBoundsRef.current?.isValid()) {
      mapRef.current.fitBounds(submittedBoundsRef.current, {
        padding: [56, 56],
        maxZoom: 19,
        animate: true,
      });
    }
  };

  return (
    <div className="space-y-3">
      {/* Layer Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 dark:border-[#232F28] dark:bg-[#18221D]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#525E57] dark:text-[#A4B3AA]">
            <Layers className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
            Map Layers:
          </span>

          <button
            type="button"
            onClick={() => setShowSubmittedLayer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showSubmittedLayer
                ? 'border-[#fa1515]/50 bg-[#FDECEC] text-[#B42318] dark:border-[#7F1D1D] dark:bg-[#381818] dark:text-[#FCA5A5]'
                : 'border-[#E5EAE5] bg-white text-[#77827B] dark:border-[#26342C] dark:bg-[#131B17]'
            }`}
          >
            {showSubmittedLayer ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            User Submission
          </button>

          {latestRevision && (
            <button
              type="button"
              onClick={() => setShowRevisionLayer((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                showRevisionLayer
                  ? 'border-[#2563eb]/50 bg-[#EDF3FA] text-[#1E4E79] dark:border-[#1E3A8A] dark:bg-[#14273B] dark:text-[#93C5FD]'
                  : 'border-[#E5EAE5] bg-white text-[#77827B] dark:border-[#26342C] dark:bg-[#131B17]'
              }`}
            >
              {showRevisionLayer ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Admin Revision #{latestRevision.revision_number}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRegisteredLayer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showRegisteredLayer
                ? 'border-[#22c55e]/50 bg-[#EAF3EC] text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]'
                : 'border-[#E5EAE5] bg-white text-[#77827B] dark:border-[#26342C] dark:bg-[#131B17]'
            }`}
          >
            {showRegisteredLayer ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            Registered Parcels
          </button>

          <button
            type="button"
            onClick={() => setShowCornerMarkers((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showCornerMarkers
                ? 'border-[#174C38]/40 bg-white text-[#202923] dark:border-[#34473C] dark:bg-[#131B17] dark:text-[#ECF2EE]'
                : 'border-[#E5EAE5] bg-white text-[#77827B] dark:border-[#26342C] dark:bg-[#131B17]'
            }`}
          >
            Corner Points
          </button>
        </div>

        <button
          type="button"
          onClick={handleFitSubmitted}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#E5EAE5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#174C38] hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#B7D9A8]"
        >
          <Maximize2 className="h-3 w-3" />
          Fit Submitted Boundary
        </button>
      </div>

      {/* Satellite Map Container */}
      <div className="relative isolate z-0 overflow-hidden rounded-xl border border-[#E5EAE5] bg-[#0F1713] dark:border-[#232F28]">
        <div ref={containerRef} className={`relative z-0 ${heightClass} w-full`} />

        {/* Basemap switcher */}
        <div className="pointer-events-auto absolute top-3 right-3 z-10 flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-black/15 bg-white/95 p-0.5 shadow-sm backdrop-blur-sm dark:border-white/15 dark:bg-[#131B17]/95">
            <button
              type="button"
              onClick={() => setBaseLayer('satellite')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                baseLayer === 'satellite'
                  ? 'bg-[#174C38] text-white'
                  : 'text-[#525E57] dark:text-[#A4B3AA]'
              }`}
            >
              Satellite
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('street')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                baseLayer === 'street'
                  ? 'bg-[#174C38] text-white'
                  : 'text-[#525E57] dark:text-[#A4B3AA]'
              }`}
            >
              Map
            </button>
          </div>
          {baseLayer === 'satellite' && (
            <button
              type="button"
              onClick={() => setShowPlaceLabels((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-sm backdrop-blur-sm ${
                showPlaceLabels
                  ? 'border-[#174C38] bg-[#174C38] text-white'
                  : 'border-black/15 bg-white/95 text-[#525E57] dark:border-white/15 dark:bg-[#131B17]/95 dark:text-[#A4B3AA]'
              }`}
            >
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
                Some map tiles could not load — try switching layers.
              </span>
            )}
          </div>
        )}

        {/* Bottom-left zoom & legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-150px)] flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-black/75 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur-sm">
            Zoom {currentZoom} ·{' '}
            {baseLayer === 'satellite'
              ? currentZoom > nativeSatZoom
                ? `Overzoomed from z${nativeSatZoom} native`
                : `Native z${Math.min(currentZoom, nativeSatZoom)}`
              : 'OSM Map'}
          </span>
          <span className="inline-flex items-center gap-2 rounded-md bg-black/75 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[#fa1515] bg-[#f60901]/40" />
              User Boundary
            </span>
            {latestRevision && (
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#3b82f6] bg-[#3b82f6]/40" />
                Admin Revision
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-[#22c55e] bg-[#22c55e]/35" />
              Registered Parcels
            </span>
          </span>
        </div>
      </div>

      {/* Overlap Verification Status Banner */}
      {submittedPoints.length < 3 ? (
        <div className="flex items-center gap-2 rounded-lg border border-[#F2E0B6] bg-[#FDF6E4] px-3.5 py-2.5 text-xs text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            This application does not contain a marked polygon yet. Use <strong>Correct Boundary</strong> below to plot an administrator boundary revision.
          </span>
        </div>
      ) : overlappingParcels.length > 0 ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#F2E0B6] bg-[#FDF6E4] px-4 py-2.5 text-xs text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Possible boundary overlap detected with {overlappingParcels.length}{' '}
              existing registered{' '}
              {overlappingParcels.length === 1 ? 'parcel' : 'parcels'}:
            </p>
            <p className="mt-0.5">
              {overlappingParcels
                .map(
                  (p) =>
                    `Survey No. ${p.surveyNumber} (${p.village} · Owner: ${p.ownerName})`
                )
                .join(' · ')}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-[#CFE3D5] bg-[#EAF3EC]/70 px-4 py-2 text-xs text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            No geometric overlap detected with existing registered Karnataka parcels.
          </span>
        </div>
      )}
    </div>
  );
}
