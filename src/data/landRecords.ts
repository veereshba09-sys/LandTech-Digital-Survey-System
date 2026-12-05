import type { GeoJsonObject } from 'geojson';
import type {
  LandParcelRecord,
  SurveyApplicationRecord,
  WorkspaceActivity,
} from '../types';

function makePolygon(
  centerLat: number,
  centerLng: number,
  dLat: number,
  dLng: number,
  props: Record<string, string | number>
): GeoJsonObject {
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [centerLng - dLng, centerLat + dLat],
          [centerLng + dLng * 1.08, centerLat + dLat * 0.92],
          [centerLng + dLng * 0.95, centerLat - dLat],
          [centerLng - dLng * 1.05, centerLat - dLat * 0.88],
          [centerLng - dLng, centerLat + dLat],
        ],
      ],
    },
  } as GeoJsonObject;
}

export const INITIAL_LAND_RECORDS: LandParcelRecord[] = [
  {
    id: 'LAND-001',
    surveyNumber: '123/1',
    village: 'Devanahalli East',
    taluk: 'Devanahalli',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    ownerName: 'Ramesh Gowda',
    ownerPhone: '9845122410',
    areaAcres: 2.5,
    landType: 'Agricultural · Irrigated',
    surveyDate: '2026-08-14',
    verificationStatus: 'Verified',
    latitude: 13.0827,
    longitude: 77.5913,
    boundaryGeojson: makePolygon(13.0827, 77.5913, 0.00055, 0.00068, {
      survey_number: '123/1',
      owner_name: 'Ramesh Gowda',
    }),
    notes: 'Parcel boundary verified with DGPS rover against settlement map.',
    createdAt: '2026-08-14T09:15:00Z',
  },
  {
    id: 'LAND-002',
    surveyNumber: '456/2',
    village: 'Yelahanka North',
    taluk: 'Yelahanka',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    ownerName: 'Lakshmi Devi N.',
    ownerPhone: '9900477812',
    areaAcres: 1.8,
    landType: 'Agricultural · Plantation',
    surveyDate: '2026-09-02',
    verificationStatus: 'Verified',
    latitude: 13.05,
    longitude: 77.6,
    boundaryGeojson: makePolygon(13.05, 77.6, 0.00046, 0.00056, {
      survey_number: '456/2',
      owner_name: 'Lakshmi Devi N.',
    }),
    notes: 'Permanent boundary stones intact along northern road corridor.',
    createdAt: '2026-09-02T11:20:00Z',
  },
  {
    id: 'LAND-003',
    surveyNumber: '789/1',
    village: 'Doddaballapura',
    taluk: 'Doddaballapura',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    ownerName: 'Srinivas Murthy',
    ownerPhone: '9741263094',
    areaAcres: 2.1,
    landType: 'Agricultural · Dryland',
    surveyDate: '2026-09-21',
    verificationStatus: 'Survey Completed',
    latitude: 13.0846,
    longitude: 77.5936,
    boundaryGeojson: makePolygon(13.0846, 77.5936, 0.00049, 0.00062, {
      survey_number: '789/1',
      owner_name: 'Srinivas Murthy',
    }),
    notes: 'Field boundary survey completed; pending final officer sign-off.',
    createdAt: '2026-09-21T08:40:00Z',
  },
  {
    id: 'LAND-004',
    surveyNumber: '124/2',
    village: 'Hoskote Rural',
    taluk: 'Hoskote',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    ownerName: 'Anitha Kumari',
    ownerPhone: '9611845009',
    areaAcres: 1.4,
    landType: 'Agricultural · Cropland',
    surveyDate: '2026-10-05',
    verificationStatus: 'Verified',
    latitude: 13.0808,
    longitude: 77.5892,
    boundaryGeojson: makePolygon(13.0808, 77.5892, 0.0004, 0.00048, {
      survey_number: '124/2',
      owner_name: 'Anitha Kumari',
    }),
    notes: 'Matches Bengaluru Rural digital cadastral registry.',
    createdAt: '2026-10-05T10:10:00Z',
  },
  {
    id: 'LAND-005',
    surveyNumber: '124/3',
    village: 'Kora Hobli',
    taluk: 'Tumakuru',
    district: 'Tumakuru',
    state: 'Karnataka',
    ownerName: 'Basavarajappa H.',
    ownerPhone: '9880219344',
    areaAcres: 4.35,
    landType: 'Agricultural · Irrigated',
    surveyDate: '2026-11-12',
    verificationStatus: 'Pending Verification',
    latitude: 13.3412,
    longitude: 77.1018,
    boundaryGeojson: makePolygon(13.3412, 77.1018, 0.00072, 0.00084, {
      survey_number: '124/3',
      owner_name: 'Basavarajappa H.',
    }),
    notes: 'Resurvey application submitted for eastern canal bund realignment.',
    createdAt: '2026-11-12T13:30:00Z',
  },
  {
    id: 'LAND-006',
    surveyNumber: '86/1',
    village: 'Huliyurdurga',
    taluk: 'Kunigal',
    district: 'Tumakuru',
    state: 'Karnataka',
    ownerName: 'Savithramma B.',
    ownerPhone: '9448051287',
    areaAcres: 3.6,
    landType: 'Agricultural · Wetland Paddy',
    surveyDate: '2026-11-19',
    verificationStatus: 'Verified',
    latitude: 13.0258,
    longitude: 77.0265,
    boundaryGeojson: makePolygon(13.0258, 77.0265, 0.00064, 0.00076, {
      survey_number: '86/1',
      owner_name: 'Savithramma B.',
    }),
    notes: 'Land record updated following joint inspection with adjacent landholder.',
    createdAt: '2026-11-19T09:05:00Z',
  },
  {
    id: 'LAND-007',
    surveyNumber: '42/7',
    village: 'Chelur',
    taluk: 'Gubbi',
    district: 'Tumakuru',
    state: 'Karnataka',
    ownerName: 'Maheshwarappa K.',
    ownerPhone: '9844380711',
    areaAcres: 5.15,
    landType: 'Agricultural · Orchard',
    surveyDate: '2026-11-28',
    verificationStatus: 'Survey Completed',
    latitude: 13.3125,
    longitude: 76.9421,
    boundaryGeojson: makePolygon(13.3125, 76.9421, 0.00078, 0.0009, {
      survey_number: '42/7',
      owner_name: 'Maheshwarappa K.',
    }),
    notes: 'Field verification scheduled for coconut and arecanut perimeter.',
    createdAt: '2026-11-28T15:10:00Z',
  },
  {
    id: 'LAND-008',
    surveyNumber: '19/2',
    village: 'Nonavinakere',
    taluk: 'Tiptur',
    district: 'Tumakuru',
    state: 'Karnataka',
    ownerName: 'Ningamma S.',
    ownerPhone: '9739128466',
    areaAcres: 2.9,
    landType: 'Agricultural · Dryland',
    surveyDate: '2026-12-01',
    verificationStatus: 'Pending Verification',
    latitude: 13.2571,
    longitude: 76.4785,
    boundaryGeojson: makePolygon(13.2571, 76.4785, 0.00058, 0.00069, {
      survey_number: '19/2',
      owner_name: 'Ningamma S.',
    }),
    notes: 'Boundary discrepancy flagged along southwest corner; under review.',
    createdAt: '2026-12-01T10:45:00Z',
  },
];

export const INITIAL_SURVEY_APPLICATIONS: SurveyApplicationRecord[] = [
  {
    id: 'APP-001',
    application_number: 'LT-2026-0412',
    applicant_id: 'USR-KORA-001',
    applicant_name: 'Basavarajappa H.',
    applicant_email: 'basavarajappa.h@landtech.in',
    phone: '9880219344',
    survey_number: '124/3',
    village: 'Kora Hobli',
    taluk: 'Tumakuru',
    district: 'Tumakuru',
    application_type: 'resurvey',
    reason: 'Resurvey',
    status: 'under_review',
    owner_approval_status: 'pending',
    parcel_id: 'LAND-005',
    declared_area_acres: 4.35,
    calculated_area_acres: 4.28,
    calculated_area_guntas: 171.2,
    ownership_details: 'Self-owned (Pattadar / Single Khata) · Ref: Khata 214',
    additional_info: 'Eastern canal bund shifted after recent monsoon maintenance.',
    boundary_points: [
      { index: 1, lat: 13.34192, lng: 77.10096 },
      { index: 2, lat: 13.34186, lng: 77.10271 },
      { index: 3, lat: 13.34048, lng: 77.1026 },
      { index: 4, lat: 13.34057, lng: 77.10092 },
    ],
    boundary_geojson: makePolygon(13.3412, 77.1018, 0.00072, 0.00084, {
      survey_number: '124/3',
      application_number: 'LT-2026-0412',
      crs: 'EPSG:4326',
    }),
    status_history: [
      {
        status: 'pending',
        changed_at: '2026-12-02T09:40:00Z',
        changed_by: 'USR-KORA-001',
        changed_by_name: 'Basavarajappa H.',
        note: 'Application submitted with 4 WGS84 boundary corners.',
      },
      {
        status: 'under_review',
        changed_at: '2026-12-02T11:15:00Z',
        changed_by: 'ADMIN-OFFICE-01',
        changed_by_name: 'Admin',
        note: 'Assigned for cadastral satellite verification.',
      },
    ],
    boundary_revisions: [],
    application_date: '2026-12-02T09:40:00Z',
    created_at: '2026-12-02T09:40:00Z',
  },
  {
    id: 'APP-002',
    application_number: 'LT-2026-0408',
    applicant_id: 'USR-KUNIGAL-002',
    applicant_name: 'Savithramma B.',
    applicant_email: 'savithramma.b@landtech.in',
    phone: '9448051287',
    survey_number: '86/1',
    village: 'Huliyurdurga',
    taluk: 'Kunigal',
    district: 'Tumakuru',
    application_type: 'resurvey',
    reason: 'Correction of land records',
    status: 'approved',
    owner_approval_status: 'approved',
    parcel_id: 'LAND-006',
    declared_area_acres: 3.6,
    calculated_area_acres: 3.58,
    calculated_area_guntas: 143.2,
    ownership_details: 'Ancestral / Inherited Land · Ref: RTC 86/1-2026',
    additional_info: 'Northern irrigation bund verified with adjacent owner.',
    boundary_points: [
      { index: 1, lat: 13.02644, lng: 77.02574 },
      { index: 2, lat: 13.02639, lng: 77.02732 },
      { index: 3, lat: 13.02516, lng: 77.02722 },
      { index: 4, lat: 13.02524, lng: 77.0257 },
    ],
    boundary_geojson: makePolygon(13.0258, 77.0265, 0.00064, 0.00076, {
      survey_number: '86/1',
      application_number: 'LT-2026-0408',
      crs: 'EPSG:4326',
    }),
    reviewed_by: 'ADMIN-OFFICE-01',
    reviewed_by_name: 'Admin',
    reviewed_at: '2026-11-28T10:20:00Z',
    status_history: [
      {
        status: 'pending',
        changed_at: '2026-11-27T14:15:00Z',
        changed_by: 'USR-KUNIGAL-002',
        changed_by_name: 'Savithramma B.',
        note: 'Application submitted with 4 WGS84 boundary corners.',
      },
      {
        status: 'approved',
        changed_at: '2026-11-28T10:20:00Z',
        changed_by: 'ADMIN-OFFICE-01',
        changed_by_name: 'Admin',
        note: 'Boundary matches cadastral record. Approved for record update.',
      },
    ],
    boundary_revisions: [],
    application_date: '2026-11-27T14:15:00Z',
    created_at: '2026-11-27T14:15:00Z',
  },
  {
    id: 'APP-003',
    application_number: 'LT-2026-0399',
    applicant_id: 'USR-GUBBI-003',
    applicant_name: 'Maheshwarappa K.',
    applicant_email: 'maheshwarappa.k@landtech.in',
    phone: '9844380711',
    survey_number: '42/7',
    village: 'Chelur',
    taluk: 'Gubbi',
    district: 'Tumakuru',
    application_type: 'new_survey',
    reason: 'Boundary dispute',
    status: 'survey_scheduled',
    owner_approval_status: 'approved',
    parcel_id: 'LAND-007',
    declared_area_acres: 5.15,
    calculated_area_acres: 5.11,
    calculated_area_guntas: 204.4,
    ownership_details: 'Joint Khata / Co-owner · Ref: Khata 119',
    additional_info: 'Field stone re-demarcation requested along coconut orchard edge.',
    boundary_points: [
      { index: 1, lat: 13.31328, lng: 76.9412 },
      { index: 2, lat: 13.31322, lng: 76.94307 },
      { index: 3, lat: 13.31172, lng: 76.94295 },
      { index: 4, lat: 13.31181, lng: 76.94115 },
    ],
    boundary_geojson: makePolygon(13.3125, 76.9421, 0.00078, 0.0009, {
      survey_number: '42/7',
      application_number: 'LT-2026-0399',
      crs: 'EPSG:4326',
    }),
    reviewed_by: 'ADMIN-OFFICE-01',
    reviewed_by_name: 'Admin',
    reviewed_at: '2026-11-23T09:10:00Z',
    status_history: [
      {
        status: 'pending',
        changed_at: '2026-11-22T11:05:00Z',
        changed_by: 'USR-GUBBI-003',
        changed_by_name: 'Maheshwarappa K.',
        note: 'Application submitted with 4 WGS84 boundary corners.',
      },
      {
        status: 'approved',
        changed_at: '2026-11-23T09:10:00Z',
        changed_by: 'ADMIN-OFFICE-01',
        changed_by_name: 'Admin',
        note: 'Approved for field survey.',
      },
      {
        status: 'survey_scheduled',
        changed_at: '2026-11-24T15:30:00Z',
        changed_by: 'ADMIN-OFFICE-01',
        changed_by_name: 'Admin',
        note: 'DGPS field team scheduled for Chelur parcel.',
      },
    ],
    boundary_revisions: [],
    application_date: '2026-11-22T11:05:00Z',
    created_at: '2026-11-22T11:05:00Z',
  },
];

export const INITIAL_WORKSPACE_ACTIVITIES: WorkspaceActivity[] = [
  {
    id: 'ACT-1',
    title: 'Resurvey application submitted',
    location: 'Survey No. 124/3 · Tumakuru',
    time: '12 minutes ago',
    status: 'Under review',
    tone: 'amber',
    surveyNumber: '124/3',
  },
  {
    id: 'ACT-2',
    title: 'Land record updated',
    location: 'Survey No. 86/1 · Kunigal',
    time: '48 minutes ago',
    status: 'Completed',
    tone: 'green',
    surveyNumber: '86/1',
  },
  {
    id: 'ACT-3',
    title: 'Field verification requested',
    location: 'Survey No. 42/7 · Gubbi',
    time: '2 hours ago',
    status: 'Scheduled',
    tone: 'blue',
    surveyNumber: '42/7',
  },
  {
    id: 'ACT-4',
    title: 'Boundary discrepancy flagged',
    location: 'Survey No. 19/2 · Tiptur',
    time: '3 hours ago',
    status: 'Needs review',
    tone: 'red',
    surveyNumber: '19/2',
  },
];

export function acresToHectares(acres: number): number {
  return Number((acres * 0.404686).toFixed(2));
}

export function calculatePolygonAreaAcres(
  points: Array<{ lat: number; lng: number }>
): number {
  if (points.length < 3) return 0;
  const earthRadiusMeters = 6378137;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    total +=
      toRad(p2.lng - p1.lng) *
      (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  const areaSqMeters = Math.abs(
    (total * earthRadiusMeters * earthRadiusMeters) / 2
  );
  return Number((areaSqMeters / 4046.8564224).toFixed(2));
}

export function coordinatesToGeoJson(
  points: Array<{ lat: number; lng: number }>,
  props: Record<string, string | number>
): GeoJsonObject | null {
  if (points.length < 3) return null;
  const ring = points.map((p) => [p.lng, p.lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([...first]);
  }
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  } as GeoJsonObject;
}
