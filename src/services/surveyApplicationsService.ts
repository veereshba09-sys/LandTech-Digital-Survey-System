import type { GeoJsonObject } from 'geojson';
import {
  formatSupabaseError,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabaseClient';
import type {
  AdminBoundaryRevision,
  ApplicationNotification,
  ApplicationStatus,
  ApplicationStatusHistoryEntry,
  BoundaryCoordinateRecord,
  SurveyApplicationInput,
  SurveyApplicationRecord,
  UserProfile,
} from '../types';

function generateApplicationNumber(): string {
  const year = new Date().getFullYear();
  const bytes = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Math.floor(Math.random() * 900000);
  }
  const code = String(10000 + (bytes[0] % 90000));
  return `LT-${year}-${code}`;
}

function validateCoordinates(points: BoundaryCoordinateRecord[]): void {
  if (!Array.isArray(points) || points.length < 3) {
    throw new Error(
      'A valid land boundary with at least 3 marked corners is required before submission.'
    );
  }
  for (const pt of points) {
    if (
      !Number.isFinite(pt.lat) ||
      !Number.isFinite(pt.lng) ||
      pt.lat < -90 ||
      pt.lat > 90 ||
      pt.lng < -180 ||
      pt.lng > 180
    ) {
      throw new Error(
        'One or more boundary corner coordinates are outside valid WGS84 bounds.'
      );
    }
  }
}

/**
 * Submits a survey application with WGS84 boundary coordinates, GeoJSON polygon,
 * and calculated area.
 *
 * In Live Supabase Mode:
 * - Requires an authenticated Supabase user.
 * - Executes a real INSERT into `survey_applications` with `.select().single()`.
 * - NEVER silently falls back to localStorage or claims success if the DB INSERT fails.
 */
export async function submitSurveyApplicationService(
  application: SurveyApplicationInput,
  currentUser?: UserProfile
): Promise<SurveyApplicationRecord> {
  validateCoordinates(application.boundary_points);
  if (!application.boundary_geojson) {
    throw new Error('A valid GeoJSON polygon is required before submission.');
  }

  const nowIso = new Date().toISOString();
  const applicationNumber = generateApplicationNumber();

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error(
        'Please sign in to your LandTech account in Settings before submitting a land survey application.'
      );
    }

    const initialHistory: ApplicationStatusHistoryEntry[] = [
      {
        status: 'pending',
        changed_at: nowIso,
        changed_by: user.id,
        changed_by_name: application.applicant_name,
        note: `Application submitted with ${application.boundary_points.length} WGS84 boundary corners (${application.calculated_area_acres.toFixed(3)} acres).`,
      },
    ];

    const payload = {
      application_number: applicationNumber,
      applicant_id: user.id,
      applicant_name: application.applicant_name.trim(),
      applicant_email:
        application.applicant_email?.trim() || user.email || null,
      phone: application.phone.trim(),
      survey_number: application.survey_number.trim() || 'Pending Assignment',
      village: application.village.trim(),
      taluk: application.taluk.trim(),
      district: application.district.trim(),
      application_type: application.application_type,
      reason: application.reason,
      parcel_id: application.parcel_id ?? null,
      boundary_points: application.boundary_points,
      boundary_geojson: application.boundary_geojson,
      declared_area_acres: application.declared_area_acres ?? null,
      calculated_area_acres: Number(application.calculated_area_acres.toFixed(3)),
      calculated_area_guntas: Number(application.calculated_area_guntas.toFixed(2)),
      ownership_details: application.ownership_details?.trim() || null,
      additional_info: application.additional_info?.trim() || null,
      supporting_documents: application.supporting_documents ?? [],
      application_date: nowIso,
      status: 'pending' as const,
      owner_approval_status: 'pending' as const,
      status_history: initialHistory,
    };

    const { data, error } = await supabase
      .from('survey_applications')
      .insert(payload)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatSupabaseError(error, 'submit survey application')
      );
    }

    return {
      ...(data as SurveyApplicationRecord),
      boundary_points:
        (data as SurveyApplicationRecord).boundary_points ??
        application.boundary_points,
      boundary_geojson:
        (data as SurveyApplicationRecord).boundary_geojson ??
        application.boundary_geojson,
      calculated_area_acres:
        (data as SurveyApplicationRecord).calculated_area_acres ??
        application.calculated_area_acres,
      calculated_area_guntas:
        (data as SurveyApplicationRecord).calculated_area_guntas ??
        application.calculated_area_guntas,
      status_history:
        (data as SurveyApplicationRecord).status_history ?? initialHistory,
      boundary_revisions: [],
    };
  }

  // Demo / Local Preview Mode ONLY (when Supabase env vars are not configured)
  const initialHistory: ApplicationStatusHistoryEntry[] = [
    {
      status: 'pending',
      changed_at: nowIso,
      changed_by: currentUser?.id || 'DEMO-USER',
      changed_by_name: application.applicant_name,
      note: `Application submitted with ${application.boundary_points.length} WGS84 boundary corners.`,
    },
  ];

  return {
    id: `APP-${Date.now()}`,
    application_number: applicationNumber,
    applicant_id: currentUser?.id || 'DEMO-USER',
    applicant_name: application.applicant_name.trim(),
    applicant_email: application.applicant_email?.trim() || currentUser?.email || null,
    phone: application.phone.trim(),
    survey_number: application.survey_number.trim() || 'Pending Assignment',
    village: application.village.trim(),
    taluk: application.taluk.trim(),
    district: application.district.trim(),
    application_type: application.application_type,
    reason: application.reason,
    status: 'pending',
    owner_approval_status: 'pending',
    parcel_id: application.parcel_id ?? null,
    boundary_points: application.boundary_points,
    boundary_geojson: application.boundary_geojson,
    declared_area_acres: application.declared_area_acres ?? null,
    calculated_area_acres: application.calculated_area_acres,
    calculated_area_guntas: application.calculated_area_guntas,
    ownership_details: application.ownership_details?.trim() || null,
    additional_info: application.additional_info?.trim() || null,
    supporting_documents: application.supporting_documents ?? [],
    status_history: initialHistory,
    boundary_revisions: [],
    application_date: nowIso,
    created_at: nowIso,
  };
}

/**
 * Loads survey applications from Supabase in Live Mode (all for admins, own for applicants via RLS).
 * Never returns demo records in Live Mode even when the live table is empty.
 */
export async function fetchSurveyApplicationsService(
  localFallback: SurveyApplicationRecord[]
): Promise<SurveyApplicationRecord[]> {
  if (!isSupabaseConfigured || !supabase) {
    return localFallback;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from('survey_applications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatSupabaseError(error, 'load survey applications'));
  }

  return Array.isArray(data) ? (data as SurveyApplicationRecord[]) : [];
}

/**
 * Retrieves a single survey application and its immutable boundary revisions by unique Application ID.
 */
export async function fetchSurveyApplicationByIdService(
  applicationId: string,
  localApplications: SurveyApplicationRecord[]
): Promise<SurveyApplicationRecord | null> {
  if (!applicationId) return null;

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('Please sign in to inspect survey application details.');
    }

    const { data: appData, error: appErr } = await supabase
      .from('survey_applications')
      .select('*')
      .eq('id', applicationId)
      .maybeSingle();

    if (appErr) {
      throw new Error(
        formatSupabaseError(appErr, 'retrieve survey application')
      );
    }

    if (!appData) return null;

    const { data: revData, error: revErr } = await supabase
      .from('application_boundary_revisions')
      .select('*')
      .eq('application_id', applicationId)
      .order('revision_number', { ascending: false });

    if (revErr) {
      console.warn('Unable to load boundary revisions:', revErr.message);
    }

    return {
      ...(appData as SurveyApplicationRecord),
      boundary_revisions: Array.isArray(revData)
        ? (revData as AdminBoundaryRevision[])
        : [],
    };
  }

  return localApplications.find((item) => item.id === applicationId) ?? null;
}

/**
 * Saves an administrator boundary correction as a NEW immutable revision in
 * `application_boundary_revisions` without overwriting the applicant's original submission.
 */
export async function saveAdminBoundaryRevisionService(params: {
  application: SurveyApplicationRecord;
  points: BoundaryCoordinateRecord[];
  geojson: GeoJsonObject;
  areaAcres: number;
  areaGuntas: number;
  revisionNote: string;
  adminUser: UserProfile;
}): Promise<{
  revision: AdminBoundaryRevision;
  updatedApplication: SurveyApplicationRecord;
  notification: ApplicationNotification;
}> {
  if (!params.adminUser.isAdmin) {
    throw new Error('Only authorized administrators can save boundary revisions.');
  }
  validateCoordinates(params.points);

  const nowIso = new Date().toISOString();
  const existingRevs = params.application.boundary_revisions ?? [];
  const nextRevisionNumber =
    existingRevs.reduce((max, r) => Math.max(max, r.revision_number), 0) + 1;
  const noteText =
    params.revisionNote.trim() ||
    'Administrator boundary verification adjustment.';

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error('Please sign in as an administrator to save boundary revisions.');
    }

    // 1. Insert immutable boundary revision row
    const { data: revData, error: revErr } = await supabase
      .from('application_boundary_revisions')
      .insert({
        application_id: params.application.id,
        revision_number: nextRevisionNumber,
        boundary_points: params.points,
        boundary_geojson: params.geojson,
        calculated_area_acres: Number(params.areaAcres.toFixed(3)),
        calculated_area_guntas: Number(params.areaGuntas.toFixed(2)),
        admin_id: user.id,
        admin_name: params.adminUser.name,
        revision_note: noteText,
      })
      .select()
      .single();

    if (revErr || !revData) {
      throw new Error(
        formatSupabaseError(revErr, 'save administrator boundary revision')
      );
    }

    const savedRevision = revData as AdminBoundaryRevision;
    const historyEntry: ApplicationStatusHistoryEntry = {
      status: params.application.status,
      changed_at: nowIso,
      changed_by: user.id,
      changed_by_name: params.adminUser.name,
      note: `Saved Admin Boundary Revision #${nextRevisionNumber} (${params.areaAcres.toFixed(3)} ac): ${noteText}`,
    };
    const nextHistory = [...(params.application.status_history ?? []), historyEntry];

    // 2. Append revision log to status_history ONLY (never overwrites original boundary_points or boundary_geojson)
    const { error: histErr } = await supabase
      .from('survey_applications')
      .update({
        status_history: nextHistory,
        updated_at: nowIso,
      })
      .eq('id', params.application.id);

    if (histErr) {
      throw new Error(
        formatSupabaseError(histErr, 'record boundary revision in application history')
      );
    }

    // 3. Persist applicant notification
    const notifPayload = {
      application_id: params.application.id,
      application_number: params.application.application_number,
      recipient_user_id: params.application.applicant_id ?? null,
      recipient_email: params.application.applicant_email ?? null,
      title: `Boundary revision recorded (${params.application.application_number})`,
      message: `Administrator ${params.adminUser.name} recorded boundary revision #${nextRevisionNumber} while preserving your original submission.`,
      decision: 'boundary_revision' as const,
      rejection_reason: null,
      read: false,
    };

    const { data: notifData } = await supabase
      .from('application_notifications')
      .insert(notifPayload)
      .select()
      .single();

    const notification: ApplicationNotification = notifData
      ? (notifData as ApplicationNotification)
      : {
          ...notifPayload,
          id: `NOTIF-${Date.now()}`,
          created_at: nowIso,
        };

    return {
      revision: savedRevision,
      updatedApplication: {
        ...params.application,
        boundary_revisions: [savedRevision, ...existingRevs],
        status_history: nextHistory,
      },
      notification,
    };
  }

  // Demo / Local Preview Mode
  const adminId = params.adminUser.id || 'ADMIN-OFFICE-01';
  const savedRevision: AdminBoundaryRevision = {
    id: `REV-${Date.now()}`,
    application_id: params.application.id,
    revision_number: nextRevisionNumber,
    boundary_points: params.points,
    boundary_geojson: params.geojson,
    calculated_area_acres: params.areaAcres,
    calculated_area_guntas: params.areaGuntas,
    admin_id: adminId,
    admin_name: params.adminUser.name,
    revision_note: noteText,
    created_at: nowIso,
  };

  const historyEntry: ApplicationStatusHistoryEntry = {
    status: params.application.status,
    changed_at: nowIso,
    changed_by: adminId,
    changed_by_name: params.adminUser.name,
    note: `Saved Admin Boundary Revision #${nextRevisionNumber} (${params.areaAcres.toFixed(3)} ac): ${noteText}`,
  };

  const notification: ApplicationNotification = {
    id: `NOTIF-${Date.now()}`,
    application_id: params.application.id,
    application_number: params.application.application_number,
    recipient_user_id: params.application.applicant_id ?? null,
    recipient_email: params.application.applicant_email ?? null,
    title: `Boundary revision recorded (${params.application.application_number})`,
    message: `Administrator ${params.adminUser.name} recorded boundary revision #${nextRevisionNumber} while preserving your original submission.`,
    decision: 'boundary_revision',
    rejection_reason: null,
    read: false,
    created_at: nowIso,
  };

  return {
    revision: savedRevision,
    updatedApplication: {
      ...params.application,
      boundary_revisions: [savedRevision, ...existingRevs],
      status_history: [...(params.application.status_history ?? []), historyEntry],
    },
    notification,
  };
}

/**
 * Executes an administrator review decision (Approve, Reject with mandatory reason,
 * or 7-state workflow transition), persists to Supabase, updates history, and notifies applicant.
 */
export async function reviewSurveyApplicationService(params: {
  application: SurveyApplicationRecord;
  nextStatus: ApplicationStatus;
  adminUser: UserProfile;
  rejectionReason?: string;
  note?: string;
}): Promise<{
  updatedApplication: SurveyApplicationRecord;
  notification: ApplicationNotification;
}> {
  if (!params.adminUser.isAdmin) {
    throw new Error(
      'Only authorized administrators can review or update application decisions.'
    );
  }

  const currentStatus = params.application.status;
  if (
    (params.nextStatus === 'approved' || params.nextStatus === 'rejected') &&
    (currentStatus === 'approved' || currentStatus === 'rejected')
  ) {
    throw new Error(
      `This application has already been ${currentStatus}. Duplicate approval or rejection actions are not allowed.`
    );
  }

  const trimmedReason = (params.rejectionReason ?? '').trim();
  if (params.nextStatus === 'rejected' && trimmedReason.length < 5) {
    throw new Error(
      'A clear rejection reason (at least 5 characters) is mandatory.'
    );
  }

  const nowIso = new Date().toISOString();
  const decisionNote =
    params.nextStatus === 'rejected'
      ? `Rejected: ${trimmedReason}`
      : params.note?.trim() ||
        (params.nextStatus === 'approved'
          ? 'Application and boundary verified and approved for survey workflow.'
          : `Status updated to ${params.nextStatus.replace(/_/g, ' ')}.`);

  const nextOwnerApproval =
    params.nextStatus === 'approved'
      ? ('approved' as const)
      : params.nextStatus === 'rejected'
        ? ('rejected' as const)
        : params.application.owner_approval_status;

  const notifDecision: ApplicationNotification['decision'] =
    params.nextStatus === 'approved'
      ? 'approved'
      : params.nextStatus === 'rejected'
        ? 'rejected'
        : 'status_update';

  const notifTitle =
    params.nextStatus === 'approved'
      ? `Survey Application Approved (${params.application.application_number})`
      : params.nextStatus === 'rejected'
        ? `Survey Application Rejected (${params.application.application_number})`
        : `Application Status Updated (${params.application.application_number})`;

  const notifMessage =
    params.nextStatus === 'approved'
      ? `Your land survey application for Survey No. ${params.application.survey_number} (${params.application.village}) has been approved by ${params.adminUser.name} and queued for the survey workflow.`
      : params.nextStatus === 'rejected'
        ? `Your land survey application for Survey No. ${params.application.survey_number} was rejected. Reason: ${trimmedReason}`
        : `Application ${params.application.application_number} is now marked as ${params.nextStatus.replace(/_/g, ' ')}.`;

  if (isSupabaseConfigured && supabase) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new Error('Please sign in as an administrator to review applications.');
    }

    const historyEntry: ApplicationStatusHistoryEntry = {
      status: params.nextStatus,
      changed_at: nowIso,
      changed_by: user.id,
      changed_by_name: params.adminUser.name,
      note: decisionNote,
    };
    const nextHistory = [...(params.application.status_history ?? []), historyEntry];

    const { data, error } = await supabase
      .from('survey_applications')
      .update({
        status: params.nextStatus,
        owner_approval_status: nextOwnerApproval,
        reviewed_by:
          params.nextStatus === 'approved' || params.nextStatus === 'rejected'
            ? user.id
            : params.application.reviewed_by ?? user.id,
        reviewed_by_name:
          params.nextStatus === 'approved' || params.nextStatus === 'rejected'
            ? params.adminUser.name
            : params.application.reviewed_by_name ?? params.adminUser.name,
        reviewed_at:
          params.nextStatus === 'approved' || params.nextStatus === 'rejected'
            ? nowIso
            : params.application.reviewed_at ?? nowIso,
        rejection_reason:
          params.nextStatus === 'rejected'
            ? trimmedReason
            : params.application.rejection_reason ?? null,
        status_history: nextHistory,
        updated_at: nowIso,
      })
      .eq('id', params.application.id)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatSupabaseError(error, 'save application review decision')
      );
    }

    const notifPayload = {
      application_id: params.application.id,
      application_number: params.application.application_number,
      recipient_user_id: params.application.applicant_id ?? null,
      recipient_email: params.application.applicant_email ?? null,
      title: notifTitle,
      message: notifMessage,
      decision: notifDecision,
      rejection_reason: params.nextStatus === 'rejected' ? trimmedReason : null,
      read: false,
    };

    const { data: notifData, error: notifErr } = await supabase
      .from('application_notifications')
      .insert(notifPayload)
      .select()
      .single();

    if (notifErr) {
      console.warn('Application updated, but notification insert failed:', notifErr.message);
    }

    const notification: ApplicationNotification = notifData
      ? (notifData as ApplicationNotification)
      : {
          ...notifPayload,
          id: `NOTIF-${Date.now()}`,
          created_at: nowIso,
        };

    return {
      updatedApplication: {
        ...(data as SurveyApplicationRecord),
        boundary_revisions: params.application.boundary_revisions ?? [],
      },
      notification,
    };
  }

  // Demo / Local Preview Mode
  const adminId = params.adminUser.id || 'ADMIN-OFFICE-01';
  const historyEntry: ApplicationStatusHistoryEntry = {
    status: params.nextStatus,
    changed_at: nowIso,
    changed_by: adminId,
    changed_by_name: params.adminUser.name,
    note: decisionNote,
  };
  const nextHistory = [...(params.application.status_history ?? []), historyEntry];

  return {
    updatedApplication: {
      ...params.application,
      status: params.nextStatus,
      owner_approval_status: nextOwnerApproval,
      reviewed_by:
        params.nextStatus === 'approved' || params.nextStatus === 'rejected'
          ? adminId
          : params.application.reviewed_by ?? adminId,
      reviewed_by_name:
        params.nextStatus === 'approved' || params.nextStatus === 'rejected'
          ? params.adminUser.name
          : params.application.reviewed_by_name ?? params.adminUser.name,
      reviewed_at:
        params.nextStatus === 'approved' || params.nextStatus === 'rejected'
          ? nowIso
          : params.application.reviewed_at ?? nowIso,
      rejection_reason:
        params.nextStatus === 'rejected'
          ? trimmedReason
          : params.application.rejection_reason ?? null,
      status_history: nextHistory,
    },
    notification: {
      id: `NOTIF-${Date.now()}`,
      application_id: params.application.id,
      application_number: params.application.application_number,
      recipient_user_id: params.application.applicant_id ?? null,
      recipient_email: params.application.applicant_email ?? null,
      title: notifTitle,
      message: notifMessage,
      decision: notifDecision,
      rejection_reason: params.nextStatus === 'rejected' ? trimmedReason : null,
      read: false,
      created_at: nowIso,
    },
  };
}
