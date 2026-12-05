import type { GeoJsonObject } from 'geojson';

export type PageName =
  | 'Dashboard'
  | 'Land Explorer'
  | 'Land Records'
  | 'Survey Applications'
  | 'My Portal'
  | 'Historical Imagery'
  | 'Reports'
  | 'Settings';

export type VerificationStatus =
  | 'Verified'
  | 'Pending Verification'
  | 'Survey Completed'
  | 'Newly Registered';

export type ApplicationStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'survey_scheduled'
  | 'survey_in_progress'
  | 'completed'
  | 'submitted'
  | 'scheduled';

export type OwnerApprovalStatus = 'pending' | 'approved' | 'rejected';

export type SurveyRequestReason =
  | 'New survey'
  | 'Resurvey'
  | 'Boundary dispute'
  | 'Correction of land records';

export interface BoundaryCoordinateRecord {
  index: number;
  lat: number;
  lng: number;
}

export interface SupportingDocumentMeta {
  name: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

export interface ApplicationStatusHistoryEntry {
  status: ApplicationStatus;
  changed_at: string;
  changed_by: string;
  changed_by_name?: string;
  note?: string;
}

export interface AdminBoundaryRevision {
  id: string;
  application_id: string;
  revision_number: number;
  boundary_points: BoundaryCoordinateRecord[];
  boundary_geojson: GeoJsonObject;
  calculated_area_acres: number;
  calculated_area_guntas: number;
  admin_id: string;
  admin_name: string;
  revision_note?: string;
  created_at: string;
}

export interface ParcelBoundaryRevision {
  id: string;
  parcel_id: string;
  revision_number: number;
  previous_boundary_geojson: GeoJsonObject | null;
  previous_boundary_points?: BoundaryCoordinateRecord[] | null;
  previous_area_acres?: number | null;
  changed_by?: string | null;
  changed_by_name?: string | null;
  revision_note?: string | null;
  created_at: string;
}

export interface ApplicationNotification {
  id: string;
  application_id: string;
  application_number: string;
  recipient_user_id?: string | null;
  recipient_email?: string | null;
  title: string;
  message: string;
  decision: 'approved' | 'rejected' | 'status_update' | 'boundary_revision';
  rejection_reason?: string | null;
  read: boolean;
  created_at: string;
}

export interface LandParcelRecord {
  id: string;
  surveyNumber: string;
  village: string;
  taluk: string;
  district: string;
  state: string;
  ownerName: string;
  ownerPhone?: string;
  ownerUserId?: string | null;
  areaAcres: number;
  landType: string;
  surveyDate: string;
  verificationStatus: VerificationStatus;
  latitude: number;
  longitude: number;
  boundaryGeojson: GeoJsonObject | null;
  boundaryPoints?: BoundaryCoordinateRecord[];
  boundaryRevisions?: ParcelBoundaryRevision[];
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SurveyApplicationInput {
  applicant_name: string;
  applicant_email?: string;
  phone: string;
  survey_number: string;
  village: string;
  taluk: string;
  district: string;
  application_type: 'new_survey' | 'resurvey';
  reason: string;
  parcel_id?: string | null;
  boundary_points: BoundaryCoordinateRecord[];
  boundary_geojson: GeoJsonObject;
  declared_area_acres?: number | null;
  calculated_area_acres: number;
  calculated_area_guntas: number;
  ownership_details?: string;
  additional_info?: string;
  supporting_documents?: SupportingDocumentMeta[];
}

export interface SurveyApplicationRecord {
  id: string;
  application_number: string;
  applicant_id?: string | null;
  applicant_name: string;
  applicant_email?: string | null;
  phone: string;
  survey_number: string;
  village: string;
  taluk: string;
  district: string;
  application_type: string;
  reason: string;
  status: ApplicationStatus;
  owner_approval_status: OwnerApprovalStatus;
  parcel_id?: string | null;
  boundary_points?: BoundaryCoordinateRecord[];
  boundary_geojson?: GeoJsonObject | null;
  declared_area_acres?: number | null;
  calculated_area_acres?: number | null;
  calculated_area_guntas?: number | null;
  ownership_details?: string | null;
  additional_info?: string | null;
  supporting_documents?: SupportingDocumentMeta[];
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  status_history?: ApplicationStatusHistoryEntry[];
  boundary_revisions?: AdminBoundaryRevision[];
  application_date?: string;
  created_at: string;
  updated_at?: string;
}

export interface WorkspaceActivity {
  id: string;
  title: string;
  location: string;
  time: string;
  status: string;
  tone: 'amber' | 'green' | 'blue' | 'red';
  surveyNumber?: string;
}

export type SatelliteDatasetChoice = 'auto' | 'sentinel2' | 'landsat';

export interface SentinelMapResult {
  success: boolean;
  mapCreated: boolean;
  mapName: string;
  ndviMapName?: string | null;
  meanNdvi?: number | null;
  dataset: string;
  sensor?: 'sentinel2' | 'landsat' | 'wayback';
  startDate: string;
  endDate: string;
  actualAcquisitionDate: string;
  cloudCover?: number | null;
  sceneCount?: number;
  nearestFallbackUsed?: boolean;
  cloudLimit: number;
  bands: string[];
  message: string;
  source: 'earth-engine' | 'esri-wayback-archive';
  tileUrlTemplate?: string;
  releaseNum?: number;
}

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  avatar: string;
  phone?: string;
  village?: string;
  taluk?: string;
  district?: string;
  role: 'admin' | 'user';
  authenticated: boolean;
  isAdmin?: boolean;
}

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'error' | 'info';
}
