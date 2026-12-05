import type { GeoJsonObject } from 'geojson';
import {
  formatSupabaseError,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabaseClient';
import type {
  BoundaryCoordinateRecord,
  LandParcelRecord,
  ParcelBoundaryRevision,
  UserProfile,
  VerificationStatus,
} from '../types';

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function normalizeVerificationStatus(value: unknown): VerificationStatus {
  const str = String(value || '').trim();
  if (
    str === 'Verified' ||
    str === 'Pending Verification' ||
    str === 'Survey Completed' ||
    str === 'Newly Registered'
  ) {
    return str;
  }
  const lower = str.toLowerCase();
  if (lower === 'verified') return 'Verified';
  if (lower === 'survey completed' || lower === 'completed') {
    return 'Survey Completed';
  }
  if (lower === 'newly registered') return 'Newly Registered';
  return 'Pending Verification';
}

export function mapDbRowToLandParcel(row: Record<string, unknown>): LandParcelRecord {
  return {
    id: String(row.id),
    surveyNumber: String(row.survey_number ?? ''),
    village: String(row.village ?? 'Not specified'),
    taluk: String(row.taluk ?? 'Not specified'),
    district: String(row.district ?? 'Karnataka'),
    state: String(row.state ?? 'Karnataka'),
    ownerName: String(row.owner_name ?? 'Not provided'),
    ownerPhone: typeof row.owner_phone === 'string' ? row.owner_phone : undefined,
    ownerUserId:
      typeof row.owner_user_id === 'string' ? row.owner_user_id : null,
    areaAcres: Number(row.area_acres) || 0,
    landType: String(row.land_type ?? 'Agricultural'),
    surveyDate:
      typeof row.survey_date === 'string'
        ? row.survey_date.slice(0, 10)
        : '',
    verificationStatus: normalizeVerificationStatus(row.verification_status),
    latitude: Number(row.latitude) || 13.0827,
    longitude: Number(row.longitude) || 77.5913,
    boundaryGeojson: (row.boundary_geojson as GeoJsonObject) ?? null,
    boundaryPoints: Array.isArray(row.boundary_points)
      ? (row.boundary_points as BoundaryCoordinateRecord[])
      : undefined,
    notes: typeof row.notes === 'string' ? row.notes : undefined,
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

/**
 * Loads all land parcels from Supabase `land_parcels` in Live Mode (never mixing demo data),
 * or returns the local workspace list in Demo Mode.
 */
export async function fetchLandParcelsService(
  localFallback: LandParcelRecord[]
): Promise<LandParcelRecord[]> {
  if (!isSupabaseConfigured || !supabase) {
    return localFallback;
  }

  const { data, error } = await supabase
    .from('land_parcels')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatSupabaseError(error, 'load land records'));
  }

  return Array.isArray(data)
    ? data.map((row) => mapDbRowToLandParcel(row as Record<string, unknown>))
    : [];
}

/**
 * Searches Supabase `land_parcels` by survey number, village, or owner name in Live Mode.
 * Returns null if not registered in Supabase (NEVER falls back to hardcoded demo parcels).
 */
export async function searchLandParcel(
  queryInput: string,
  localRecords: LandParcelRecord[]
): Promise<LandParcelRecord | null> {
  const query = queryInput.trim();
  if (!query) return null;

  if (isSupabaseConfigured && supabase) {
    // 1. Try exact case-insensitive match on survey_number first
    const exactRes = await supabase
      .from('land_parcels')
      .select('*')
      .ilike('survey_number', query)
      .limit(1)
      .maybeSingle();

    if (exactRes.error) {
      throw new Error(
        formatSupabaseError(exactRes.error, 'search land records')
      );
    }

    if (exactRes.data) {
      return mapDbRowToLandParcel(exactRes.data as Record<string, unknown>);
    }

    // 2. Try sanitized partial match on survey_number, village, or owner_name
    const safeFilter = query.replace(/[,()*%]/g, '').trim();
    if (!safeFilter) return null;

    const partialRes = await supabase
      .from('land_parcels')
      .select('*')
      .or(
        `survey_number.ilike.%${safeFilter}%,village.ilike.%${safeFilter}%,owner_name.ilike.%${safeFilter}%`
      )
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (partialRes.error) {
      throw new Error(
        formatSupabaseError(partialRes.error, 'search land records')
      );
    }

    return partialRes.data
      ? mapDbRowToLandParcel(partialRes.data as Record<string, unknown>)
      : null;
  }

  // Demo / Local Preview Mode only
  const normalized = query.toLowerCase();
  const exact = localRecords.find(
    (item) => item.surveyNumber.toLowerCase() === normalized
  );
  if (exact) return exact;

  const partial = localRecords.find(
    (item) =>
      item.surveyNumber.toLowerCase().includes(normalized) ||
      item.village.toLowerCase().includes(normalized) ||
      item.ownerName.toLowerCase().includes(normalized) ||
      item.id.toLowerCase().includes(normalized)
  );
  return partial ?? null;
}

/**
 * Registers a new land parcel with validated WGS84 coordinates and GeoJSON boundary.
 */
export async function registerLandParcelService(
  input: Omit<LandParcelRecord, 'id' | 'createdAt' | 'updatedAt'>,
  currentUser: UserProfile,
  existingCount = 0
): Promise<LandParcelRecord> {
  if (!input.ownerName.trim() || !input.village.trim() || !input.taluk.trim() || !input.district.trim()) {
    throw new Error('Owner name, village, taluk, and district are required.');
  }
  if (!Number.isFinite(input.areaAcres) || input.areaAcres <= 0) {
    throw new Error('Land area must be a positive number in acres.');
  }
  if (!isValidLatLng(input.latitude, input.longitude)) {
    throw new Error('Parcel center coordinates must be valid WGS84 latitude/longitude.');
  }

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error(
        'Please sign in to your LandTech account in Settings before registering a land parcel.'
      );
    }

    const payload = {
      survey_number: input.surveyNumber.trim() || 'Pending Assignment',
      village: input.village.trim(),
      taluk: input.taluk.trim(),
      district: input.district.trim(),
      state: input.state || 'Karnataka',
      owner_name: input.ownerName.trim(),
      owner_phone: input.ownerPhone?.trim() || null,
      owner_user_id: input.ownerUserId ?? user.id,
      created_by: user.id,
      area_acres: Number(input.areaAcres.toFixed(3)),
      land_type: input.landType,
      survey_date: input.surveyDate || new Date().toISOString().slice(0, 10),
      verification_status: input.verificationStatus,
      latitude: Number(input.latitude.toFixed(6)),
      longitude: Number(input.longitude.toFixed(6)),
      boundary_geojson: input.boundaryGeojson,
      boundary_points: input.boundaryPoints ?? null,
      notes: input.notes?.trim() || null,
    };

    const { data, error } = await supabase
      .from('land_parcels')
      .insert(payload)
      .select()
      .single();

    if (error || !data) {
      throw new Error(formatSupabaseError(error, 'register land parcel'));
    }

    return mapDbRowToLandParcel(data as Record<string, unknown>);
  }

  // Demo / Local Preview Mode only
  return {
    ...input,
    id: `LAND-${String(existingCount + 1).padStart(3, '0')}`,
    ownerUserId: currentUser.id ?? null,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Updates land parcel information and/or boundary coordinates.
 * Whenever the boundary changes, archives the previous boundary version in
 * `parcel_boundary_revisions` so historical versions are preserved.
 */
export async function updateLandParcelService(params: {
  existingParcel: LandParcelRecord;
  updates: Partial<
    Pick<
      LandParcelRecord,
      | 'surveyNumber'
      | 'ownerName'
      | 'ownerPhone'
      | 'village'
      | 'taluk'
      | 'district'
      | 'areaAcres'
      | 'landType'
      | 'verificationStatus'
      | 'latitude'
      | 'longitude'
      | 'boundaryGeojson'
      | 'boundaryPoints'
      | 'notes'
    >
  >;
  revisionNote?: string;
  currentUser: UserProfile;
}): Promise<LandParcelRecord> {
  const { existingParcel, updates, revisionNote, currentUser } = params;

  const nextLat = updates.latitude ?? existingParcel.latitude;
  const nextLng = updates.longitude ?? existingParcel.longitude;
  if (!isValidLatLng(nextLat, nextLng)) {
    throw new Error('Updated coordinates must be valid WGS84 latitude/longitude.');
  }

  const boundaryChanged =
    updates.boundaryGeojson !== undefined &&
    JSON.stringify(updates.boundaryGeojson) !==
      JSON.stringify(existingParcel.boundaryGeojson);

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error('Please sign in to update land records.');
    }

    // Preserve previous boundary version before modifying parcel geometry
    if (boundaryChanged && existingParcel.boundaryGeojson) {
      const { data: revList } = await supabase
        .from('parcel_boundary_revisions')
        .select('revision_number')
        .eq('parcel_id', existingParcel.id)
        .order('revision_number', { ascending: false })
        .limit(1);

      const nextRevNum =
        Array.isArray(revList) && revList.length > 0
          ? Number(revList[0].revision_number || 0) + 1
          : 1;

      const { error: revErr } = await supabase
        .from('parcel_boundary_revisions')
        .insert({
          parcel_id: existingParcel.id,
          revision_number: nextRevNum,
          previous_boundary_geojson: existingParcel.boundaryGeojson,
          previous_boundary_points: existingParcel.boundaryPoints ?? null,
          previous_area_acres: existingParcel.areaAcres,
          changed_by: user.id,
          changed_by_name: currentUser.name,
          revision_note:
            revisionNote?.trim() ||
            'Previous parcel boundary archived prior to update.',
        });

      if (revErr) {
        throw new Error(
          formatSupabaseError(revErr, 'archive previous parcel boundary revision')
        );
      }
    }

    const dbPayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.surveyNumber !== undefined) {
      dbPayload.survey_number = updates.surveyNumber.trim();
    }
    if (updates.ownerName !== undefined) {
      dbPayload.owner_name = updates.ownerName.trim();
    }
    if (updates.ownerPhone !== undefined) {
      dbPayload.owner_phone = updates.ownerPhone.trim() || null;
    }
    if (updates.village !== undefined) dbPayload.village = updates.village.trim();
    if (updates.taluk !== undefined) dbPayload.taluk = updates.taluk.trim();
    if (updates.district !== undefined) dbPayload.district = updates.district.trim();
    if (updates.areaAcres !== undefined) {
      dbPayload.area_acres = Number(updates.areaAcres.toFixed(3));
    }
    if (updates.landType !== undefined) dbPayload.land_type = updates.landType;
    if (updates.verificationStatus !== undefined) {
      dbPayload.verification_status = updates.verificationStatus;
    }
    if (updates.latitude !== undefined) {
      dbPayload.latitude = Number(updates.latitude.toFixed(6));
    }
    if (updates.longitude !== undefined) {
      dbPayload.longitude = Number(updates.longitude.toFixed(6));
    }
    if (updates.boundaryGeojson !== undefined) {
      dbPayload.boundary_geojson = updates.boundaryGeojson;
    }
    if (updates.boundaryPoints !== undefined) {
      dbPayload.boundary_points = updates.boundaryPoints;
    }
    if (updates.notes !== undefined) dbPayload.notes = updates.notes.trim() || null;

    const { data, error } = await supabase
      .from('land_parcels')
      .update(dbPayload)
      .eq('id', existingParcel.id)
      .select()
      .single();

    if (error || !data) {
      throw new Error(formatSupabaseError(error, 'update land parcel'));
    }

    return mapDbRowToLandParcel(data as Record<string, unknown>);
  }

  // Demo / Local Preview Mode
  const nextRevisions = [...(existingParcel.boundaryRevisions ?? [])];
  if (boundaryChanged && existingParcel.boundaryGeojson) {
    const nextNum =
      nextRevisions.reduce((m, r) => Math.max(m, r.revision_number), 0) + 1;
    nextRevisions.unshift({
      id: `PREV-${Date.now()}`,
      parcel_id: existingParcel.id,
      revision_number: nextNum,
      previous_boundary_geojson: existingParcel.boundaryGeojson,
      previous_boundary_points: existingParcel.boundaryPoints ?? null,
      previous_area_acres: existingParcel.areaAcres,
      changed_by: currentUser.id ?? 'ADMIN-OFFICE-01',
      changed_by_name: currentUser.name,
      revision_note:
        revisionNote?.trim() || 'Previous parcel boundary archived prior to update.',
      created_at: new Date().toISOString(),
    });
  }

  return {
    ...existingParcel,
    ...updates,
    boundaryRevisions: nextRevisions,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fetches archived boundary revisions for a given land parcel.
 */
export async function fetchParcelBoundaryRevisionsService(
  parcelId: string
): Promise<ParcelBoundaryRevision[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const { data, error } = await supabase
    .from('parcel_boundary_revisions')
    .select('*')
    .eq('parcel_id', parcelId)
    .order('revision_number', { ascending: false });

  if (error) {
    throw new Error(
      formatSupabaseError(error, 'load parcel boundary revision history')
    );
  }

  return Array.isArray(data) ? (data as ParcelBoundaryRevision[]) : [];
}

/**
 * Marks a land parcel as Verified in Supabase.
 */
export async function verifyLandParcelService(
  parcelId: string
): Promise<LandParcelRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Please sign in as an administrator to verify land parcels.');
  }

  const { data, error } = await supabase
    .from('land_parcels')
    .update({
      verification_status: 'verified',
      updated_at: new Date().toISOString(),
    })
    .eq('id', parcelId)
    .select()
    .single();
if (error || !data) {
  console.error('[LandTech Verification Error]', {
    message: error?.message,
    code: error?.code,
    details: error?.details,
    hint: error?.hint,
    parcelId,
    userId: user.id,
  });

  throw new Error(
    error?.message || 'Verification failed: no parcel was returned.'
  );
}

  return mapDbRowToLandParcel(data as Record<string, unknown>);
}

/**
 * Deletes a land parcel from Supabase (admin-enforced by RLS).
 */
export async function deleteLandParcelService(parcelId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Please sign in as an administrator to delete land parcels.');
  }

  const { error } = await supabase
    .from('land_parcels')
    .delete()
    .eq('id', parcelId);

  if (error) {
    throw new Error(formatSupabaseError(error, 'delete land parcel'));
  }
}
