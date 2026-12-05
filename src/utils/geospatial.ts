import type { Feature, Polygon } from 'geojson';

export interface BoundaryPoint {
  id: string;
  lat: number;
  lng: number;
}

export interface CalculatedLandArea {
  squareMeters: number;
  acres: number;
  hectares: number;
  wholeAcres: number;
  guntas: number;
  formattedAcresGuntas: string;
  perimeterMeters: number;
}

export interface PolygonValidationResult {
  valid: boolean;
  reason?: string;
  selfIntersects: boolean;
}

const EARTH_RADIUS_METERS = 6378137;
const SQ_METERS_PER_ACRE = 4046.8564224;
const GUNTAS_PER_ACRE = 40;
const MIN_POINT_DISTANCE_METERS = 1.5;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Checks whether a candidate coordinate is too close (< 1.5 m) to an existing vertex
 * to avoid accidental double-tap duplicates.
 */
export function isDuplicateBoundaryPoint(
  candidate: { lat: number; lng: number },
  existing: Array<{ lat: number; lng: number }>,
  ignoreIndex?: number
): boolean {
  return existing.some((pt, idx) => {
    if (ignoreIndex !== undefined && idx === ignoreIndex) return false;
    return haversineDistanceMeters(candidate, pt) < MIN_POINT_DISTANCE_METERS;
  });
}

export function isValidWgs84Coord(pt: { lat: number; lng: number }): boolean {
  return (
    Number.isFinite(pt.lat) &&
    Number.isFinite(pt.lng) &&
    pt.lat >= -90 &&
    pt.lat <= 90 &&
    pt.lng >= -180 &&
    pt.lng <= 180
  );
}

/**
 * Orientation helper for 2D segment intersection check.
 */
function orientation(
  p: { x: number; y: number },
  q: { x: number; y: number },
  r: { x: number; y: number }
): number {
  const val = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(val) < 1e-12) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(
  p: { x: number; y: number },
  q: { x: number; y: number },
  r: { x: number; y: number }
): boolean {
  return (
    q.x <= Math.max(p.x, r.x) + 1e-12 &&
    q.x >= Math.min(p.x, r.x) - 1e-12 &&
    q.y <= Math.max(p.y, r.y) + 1e-12 &&
    q.y >= Math.min(p.y, r.y) - 1e-12
  );
}

function segmentsIntersect(
  p1: { x: number; y: number },
  q1: { x: number; y: number },
  p2: { x: number; y: number },
  q2: { x: number; y: number }
): boolean {
  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

/**
 * Detects whether a closed polygon ring has any non-adjacent crossing edges.
 */
export function hasSelfIntersection(
  points: Array<{ lat: number; lng: number }>
): boolean {
  const n = points.length;
  if (n < 4) return false;

  const avgLatRad = toRad(
    points.reduce((sum, p) => sum + p.lat, 0) / points.length
  );
  const cosLat = Math.cos(avgLatRad);
  const projected = points.map((p) => ({
    x: p.lng * cosLat,
    y: p.lat,
  }));

  for (let i = 0; i < n; i++) {
    const a1 = projected[i];
    const a2 = projected[(i + 1) % n];

    for (let j = i + 2; j < n; j++) {
      // Skip adjacent closing edge pair (first edge vs last edge)
      if (i === 0 && j === n - 1) continue;

      const b1 = projected[j];
      const b2 = projected[(j + 1) % n];

      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Validates polygon geometry before area calculation or database storage.
 */
export function validateBoundaryPolygon(
  points: Array<{ lat: number; lng: number }>
): PolygonValidationResult {
  if (points.length < 3) {
    return {
      valid: false,
      selfIntersects: false,
      reason: `Mark at least 3 corners on the satellite map (${points.length} marked so far).`,
    };
  }

  for (let i = 0; i < points.length; i++) {
    if (!isValidWgs84Coord(points[i])) {
      return {
        valid: false,
        selfIntersects: false,
        reason: `Corner point ${i + 1} has invalid WGS84 coordinates.`,
      };
    }
    for (let j = i + 1; j < points.length; j++) {
      if (haversineDistanceMeters(points[i], points[j]) < MIN_POINT_DISTANCE_METERS) {
        return {
          valid: false,
          selfIntersects: false,
          reason: `Corner points ${i + 1} and ${j + 1} overlap. Drag or delete one to fix.`,
        };
      }
    }
  }

  if (hasSelfIntersection(points)) {
    return {
      valid: false,
      selfIntersects: true,
      reason:
        'Boundary lines cross each other. Drag a corner marker or delete the crossed point to create a valid land boundary.',
    };
  }

  const area = calculateGeodesicLandArea(points);
  if (area.squareMeters < 10) {
    return {
      valid: false,
      selfIntersects: false,
      reason: 'Marked boundary area is too small. Place corners around the full land parcel.',
    };
  }

  return {
    valid: true,
    selfIntersects: false,
  };
}

/**
 * Computes spherical geodesic polygon area (WGS84) in sq meters, acres, guntas, hectares, and perimeter.
 */
export function calculateGeodesicLandArea(
  points: Array<{ lat: number; lng: number }>
): CalculatedLandArea {
  if (points.length < 3) {
    return {
      squareMeters: 0,
      acres: 0,
      hectares: 0,
      wholeAcres: 0,
      guntas: 0,
      formattedAcresGuntas: '0 Ac 0.0 Guntas',
      perimeterMeters: 0,
    };
  }

  let sphericalSum = 0;
  let perimeterMeters = 0;

  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    sphericalSum +=
      toRad(p2.lng - p1.lng) *
      (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
    perimeterMeters += haversineDistanceMeters(p1, p2);
  }

  const squareMeters = Math.abs(
    (sphericalSum * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2
  );
  const rawAcres = squareMeters / SQ_METERS_PER_ACRE;
  const acres = Number(rawAcres.toFixed(3));
  const hectares = Number((squareMeters / 10000).toFixed(3));

  const totalGuntas = rawAcres * GUNTAS_PER_ACRE;
  const wholeAcres = Math.floor(totalGuntas / GUNTAS_PER_ACRE);
  const guntas = Number((totalGuntas - wholeAcres * GUNTAS_PER_ACRE).toFixed(1));

  const formattedAcresGuntas =
    wholeAcres > 0
      ? `${wholeAcres} ${wholeAcres === 1 ? 'Acre' : 'Acres'} ${guntas.toFixed(1)} Guntas`
      : `${guntas.toFixed(1)} Guntas`;

  return {
    squareMeters: Math.round(squareMeters),
    acres,
    hectares,
    wholeAcres,
    guntas,
    formattedAcresGuntas,
    perimeterMeters: Math.round(perimeterMeters),
  };
}

/**
 * Builds a standards-compliant GeoJSON Feature<Polygon> using WGS84 (EPSG:4326) [lng, lat] order.
 */
export function buildBoundaryGeoJson(
  points: Array<{ lat: number; lng: number }>,
  properties: Record<string, string | number | boolean | null> = {}
): Feature<Polygon> | null {
  if (points.length < 3) return null;

  const ring: number[][] = points.map((p) => [
    Number(p.lng.toFixed(6)),
    Number(p.lat.toFixed(6)),
  ]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }

  return {
    type: 'Feature',
    properties: {
      crs: 'EPSG:4326',
      point_count: points.length,
      ...properties,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

/**
 * Computes centroid of a set of boundary points.
 */
export function getBoundaryCentroid(
  points: Array<{ lat: number; lng: number }>
): { lat: number; lng: number } | null {
  if (points.length === 0) return null;
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

/**
 * Escapes text before embedding into Leaflet tooltips or popups.
 */
export function escapeMapHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats an area in acres into Karnataka Acres & Guntas notation (1 Acre = 40 Guntas).
 */
export function formatAcresAndGuntas(acres: number): string {
  if (!Number.isFinite(acres) || acres <= 0) return '0 Ac 0.0 Guntas';
  const totalGuntas = acres * GUNTAS_PER_ACRE;
  const wholeAcres = Math.floor(totalGuntas / GUNTAS_PER_ACRE);
  const guntas = Number((totalGuntas - wholeAcres * GUNTAS_PER_ACRE).toFixed(1));
  return wholeAcres > 0
    ? `${wholeAcres} ${wholeAcres === 1 ? 'Acre' : 'Acres'} ${guntas.toFixed(1)} Guntas`
    : `${guntas.toFixed(1)} Guntas`;
}

/**
 * Extracts outer polygon ring [{lat, lng}] from a GeoJSON Feature<Polygon> or Polygon.
 */
export function extractPolygonRingFromGeoJson(
  geojson: unknown
): Array<{ lat: number; lng: number }> {
  if (!geojson || typeof geojson !== 'object') return [];
  const obj = geojson as {
    type?: string;
    geometry?: { type?: string; coordinates?: unknown };
    coordinates?: unknown;
  };

  let coords: unknown = null;
  if (obj.type === 'Feature' && obj.geometry?.type === 'Polygon') {
    coords = obj.geometry.coordinates;
  } else if (obj.type === 'Polygon') {
    coords = obj.coordinates;
  }

  if (!Array.isArray(coords) || !Array.isArray(coords[0])) return [];
  const outer = coords[0] as unknown[];
  const pts: Array<{ lat: number; lng: number }> = [];

  for (const pair of outer) {
    if (
      Array.isArray(pair) &&
      pair.length >= 2 &&
      Number.isFinite(Number(pair[0])) &&
      Number.isFinite(Number(pair[1]))
    ) {
      pts.push({ lat: Number(pair[1]), lng: Number(pair[0]) });
    }
  }

  // Drop duplicated closing point for vertex-level operations
  if (
    pts.length > 3 &&
    Math.abs(pts[0].lat - pts[pts.length - 1].lat) < 1e-8 &&
    Math.abs(pts[0].lng - pts[pts.length - 1].lng) < 1e-8
  ) {
    pts.pop();
  }
  return pts;
}

function pointInPolygon(
  pt: { lat: number; lng: number },
  ring: Array<{ lat: number; lng: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lng;
    const yi = ring[i].lat;
    const xj = ring[j].lng;
    const yj = ring[j].lat;

    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Checks whether two WGS84 polygons intersect or overlap (edge intersection or containment).
 */
export function polygonsOverlap(
  polyA: Array<{ lat: number; lng: number }>,
  polyB: Array<{ lat: number; lng: number }>
): boolean {
  if (polyA.length < 3 || polyB.length < 3) return false;

  // Fast bounding-box rejection
  const minLatA = Math.min(...polyA.map((p) => p.lat));
  const maxLatA = Math.max(...polyA.map((p) => p.lat));
  const minLngA = Math.min(...polyA.map((p) => p.lng));
  const maxLngA = Math.max(...polyA.map((p) => p.lng));

  const minLatB = Math.min(...polyB.map((p) => p.lat));
  const maxLatB = Math.max(...polyB.map((p) => p.lat));
  const minLngB = Math.min(...polyB.map((p) => p.lng));
  const maxLngB = Math.max(...polyB.map((p) => p.lng));

  if (maxLatA < minLatB || maxLatB < minLatA || maxLngA < minLngB || maxLngB < minLngA) {
    return false;
  }

  // Edge intersection check
  for (let i = 0; i < polyA.length; i++) {
    const a1 = { x: polyA[i].lng, y: polyA[i].lat };
    const a2 = {
      x: polyA[(i + 1) % polyA.length].lng,
      y: polyA[(i + 1) % polyA.length].lat,
    };
    for (let j = 0; j < polyB.length; j++) {
      const b1 = { x: polyB[j].lng, y: polyB[j].lat };
      const b2 = {
        x: polyB[(j + 1) % polyB.length].lng,
        y: polyB[(j + 1) % polyB.length].lat,
      };
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }

  // Containment check in either direction
  if (polyA.some((pt) => pointInPolygon(pt, polyB))) return true;
  if (polyB.some((pt) => pointInPolygon(pt, polyA))) return true;
  return false;
}
