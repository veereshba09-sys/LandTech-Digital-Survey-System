import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Loader2, Satellite } from 'lucide-react';
import {
  AdaptiveSatelliteLayer,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  createSatelliteLabelsLayer,
  createStandardMapLayer,
} from '../config/mapLayers';

interface MapPoint {
  lat: number;
  lng: number;
}

interface BoundaryMiniMapProps {
  points: MapPoint[];
  onAddPoint: (pt: MapPoint) => void;
  heightClass?: string;
}

export function BoundaryMiniMap({
  points,
  onAddPoint,
  heightClass = 'h-[300px]',
}: BoundaryMiniMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onAddPointRef = useRef(onAddPoint);
  const [basemap, setBasemap] = useState<'satellite' | 'streets'>('satellite');
  const [tilesLoading, setTilesLoading] = useState(false);

  useEffect(() => {
    onAddPointRef.current = onAddPoint;
  }, [onAddPoint]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.0836, 77.591],
      zoom: 17,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    const group = L.layerGroup().addTo(map);
    layerGroupRef.current = group;

    map.on('click', (e: L.LeafletMouseEvent) => {
      onAddPointRef.current({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    });

    mapRef.current = map;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      labelsLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Shared high-resolution Satellite (native z18-19) & OpenStreetMap Standard Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    if (labelsLayerRef.current) map.removeLayer(labelsLayerRef.current);
    setTilesLoading(false);

    if (basemap === 'satellite') {
      const sat = new AdaptiveSatelliteLayer({
        onLoadingChange: setTilesLoading,
      });
      sat.addTo(map);
      sat.bringToBack();

      const labels = createSatelliteLabelsLayer(0.85).addTo(map);

      baseLayerRef.current = sat;
      labelsLayerRef.current = labels;
    } else {
      const streets = createStandardMapLayer({
        onLoadingChange: setTilesLoading,
      }).addTo(map);
      streets.bringToBack();

      baseLayerRef.current = streets;
      labelsLayerRef.current = null;
    }
  }, [basemap]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    const validPoints = points.filter(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        p.lat !== 0 &&
        p.lng !== 0
    );

    if (validPoints.length >= 3) {
      L.polygon(
        validPoints.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#fa1515',
          weight: 2.25,
          fillColor: '#f60901',
          fillOpacity: 0.25,
        }
      ).addTo(group);
    } else if (validPoints.length === 2) {
      L.polyline(
        validPoints.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#fa1515',
          weight: 2,
          dashArray: '4 4',
        }
      ).addTo(group);
    }

    validPoints.forEach((pt, idx) => {
      L.circleMarker([pt.lat, pt.lng], {
        radius: 5.5,
        color: '#fa1515',
        weight: 2.25,
        fillColor: '#FFFFFF',
        fillOpacity: 1,
      })
        .bindTooltip(`P${idx + 1} (${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)})`, {
          direction: 'top',
          offset: [0, -6],
          className: 'landtech-tooltip',
        })
        .addTo(group);
    });

    if (validPoints.length >= 3) {
      const bounds = L.latLngBounds(
        validPoints.map((p) => [p.lat, p.lng] as [number, number])
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
      }
    }
  }, [points]);

  return (
    <div className="relative isolate z-0 overflow-hidden rounded-lg border border-[#E5EAE5] dark:border-[#232F28]">
      <div ref={containerRef} className={`relative z-0 ${heightClass} w-full cursor-crosshair`} />
      <div className="pointer-events-auto absolute top-2.5 left-2.5 z-10 flex items-center gap-2">
        <div className="flex items-center rounded-md border border-[#E5EAE5] bg-white/95 p-0.5 shadow-xs dark:border-[#26342C] dark:bg-[#131B17]/95">
          <button
            type="button"
            onClick={() => setBasemap('satellite')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              basemap === 'satellite'
                ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                : 'text-[#77827B]'
            }`}
          >
            <Satellite className="h-3 w-3" />
            Satellite
          </button>
          <button
            type="button"
            onClick={() => setBasemap('streets')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              basemap === 'streets'
                ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                : 'text-[#77827B]'
            }`}
          >
            <Layers className="h-3 w-3" />
            Map
          </button>
        </div>
        {tilesLoading && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[#CFE3D5] bg-white/95 px-2 py-1 text-[11px] font-medium text-[#174C38] shadow-xs dark:border-[#244D3A] dark:bg-[#131B17]/95 dark:text-[#B7D9A8]">
            <Loader2 className="h-3 w-3 animate-spin" />
            Loading...
          </span>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 rounded-md border border-[#E5EAE5] bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#202923] shadow-xs backdrop-blur-xs dark:border-[#26342C] dark:bg-[#131B17]/95 dark:text-[#ECF2EE]">
        Click on satellite imagery to mark boundary corners
      </div>
    </div>
  );
}
