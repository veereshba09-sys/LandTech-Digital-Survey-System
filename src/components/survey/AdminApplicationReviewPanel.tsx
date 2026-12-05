import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock3,
  Code2,
  Copy,
  Edit3,
  FileText,
  History,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminBoundaryRevision,
  ApplicationStatus,
  LandParcelRecord,
  SurveyApplicationRecord,
  UserProfile,
} from '../../types';
import {
  type BoundaryPoint,
  buildBoundaryGeoJson,
  calculateGeodesicLandArea,
  extractPolygonRingFromGeoJson,
  formatAcresAndGuntas,
  validateBoundaryPolygon,
} from '../../utils/geospatial';
import { LandTechBadge } from '../LandTechBadge';
import { AdminVerificationMap } from '../map/AdminVerificationMap';
import { BoundaryMarkingMap } from '../map/BoundaryMarkingMap';

interface AdminApplicationReviewPanelProps {
  application: SurveyApplicationRecord;
  registeredParcels: LandParcelRecord[];
  currentUser: UserProfile;
  onBackToApplications: () => void;
  onCloseReview: () => void;
  onSaveBoundaryRevision: (params: {
    application: SurveyApplicationRecord;
    points: Array<{ index: number; lat: number; lng: number }>;
    geojson: GeoJSON.GeoJsonObject;
    areaAcres: number;
    areaGuntas: number;
    revisionNote: string;
  }) => Promise<void>;
  onDecision: (params: {
    application: SurveyApplicationRecord;
    nextStatus: ApplicationStatus;
    rejectionReason?: string;
    note?: string;
  }) => Promise<void>;
}

const WORKFLOW_PROGRESSION_OPTIONS: Array<{
  value: ApplicationStatus;
  label: string;
}> = [
  { value: 'under_review', label: 'Under Review' },
  { value: 'survey_scheduled', label: 'Survey Scheduled' },
  { value: 'survey_in_progress', label: 'Survey In Progress' },
  { value: 'completed', label: 'Completed' },
];

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminApplicationReviewPanel({
  application,
  registeredParcels,
  currentUser,
  onBackToApplications,
  onCloseReview,
  onSaveBoundaryRevision,
  onDecision,
}: AdminApplicationReviewPanelProps) {
  const [showGeoJson, setShowGeoJson] = useState(false);
  const [copiedGeoJson, setCopiedGeoJson] = useState(false);

  // Admin Boundary Revision Editor state
  const [editingRevision, setEditingRevision] = useState(false);
  const [revisionPoints, setRevisionPoints] = useState<BoundaryPoint[]>([]);
  const [revisionNote, setRevisionNote] = useState('');
  const [savingRevision, setSavingRevision] = useState(false);

  // Approval confirmation & Rejection dialog states
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');

  // Workflow progression state (for already-approved / under-review apps)
  const [selectedProgression, setSelectedProgression] =
    useState<ApplicationStatus>('survey_scheduled');

  const isAdmin = Boolean(currentUser.isAdmin);
  const revisions: AdminBoundaryRevision[] = application.boundary_revisions ?? [];
  const latestRevision = revisions.length > 0 ? revisions[0] : null;

  const submittedPoints = useMemo(() => {
    if (application.boundary_points && application.boundary_points.length > 0) {
      return application.boundary_points;
    }
    return extractPolygonRingFromGeoJson(application.boundary_geojson).map(
      (pt, idx) => ({ index: idx + 1, lat: pt.lat, lng: pt.lng })
    );
  }, [application.boundary_geojson, application.boundary_points]);

  const computedArea = useMemo(() => {
    if (submittedPoints.length >= 3) {
      return calculateGeodesicLandArea(submittedPoints);
    }
    const acres = Number(application.calculated_area_acres) || 0;
    return {
      squareMeters: Math.round(acres * 4046.8564224),
      acres,
      hectares: Number((acres * 0.404686).toFixed(3)),
      wholeAcres: Math.floor(acres),
      guntas: Number(((acres - Math.floor(acres)) * 40).toFixed(1)),
      formattedAcresGuntas: formatAcresAndGuntas(acres),
      perimeterMeters: 0,
    };
  }, [application.calculated_area_acres, submittedPoints]);

  const resolvedGeoJson = useMemo(() => {
    if (application.boundary_geojson) return application.boundary_geojson;
    if (submittedPoints.length >= 3) {
      return buildBoundaryGeoJson(submittedPoints, {
        application_id: application.id,
        application_number: application.application_number,
        survey_number: application.survey_number,
      });
    }
    return null;
  }, [application, submittedPoints]);

  // Reset modal/editor states when switching to a different application
  useEffect(() => {
    setEditingRevision(false);
    setShowApproveConfirm(false);
    setShowRejectDialog(false);
    setRejectionReason('');
    setActionError('');
  }, [application.id]);

  const alreadyDecided =
    application.status === 'approved' ||
    application.status === 'rejected' ||
    application.status === 'survey_scheduled' ||
    application.status === 'survey_in_progress' ||
    application.status === 'completed';

  const handleStartRevisionEdit = () => {
    const source =
      latestRevision?.boundary_points && latestRevision.boundary_points.length >= 3
        ? latestRevision.boundary_points
        : submittedPoints;
    setRevisionPoints(
      source.map((pt, idx) => ({
        id: `rev-pt-${idx}-${Date.now()}`,
        lat: pt.lat,
        lng: pt.lng,
      }))
    );
    setRevisionNote('');
    setActionError('');
    setEditingRevision(true);
  };

  const handleSaveRevision = async () => {
    setActionError('');
    const validation = validateBoundaryPolygon(revisionPoints);
    if (!validation.valid) {
      setActionError(
        validation.reason || 'Mark at least 3 valid, non-crossing points.'
      );
      return;
    }

    const revArea = calculateGeodesicLandArea(revisionPoints);
    const revGeo = buildBoundaryGeoJson(revisionPoints, {
      application_id: application.id,
      application_number: application.application_number,
      survey_number: application.survey_number,
      revision_type: 'admin_correction',
      area_acres: revArea.acres,
    });
    if (!revGeo) return;

    setSavingRevision(true);
    try {
      await onSaveBoundaryRevision({
        application,
        points: revisionPoints.map((pt, idx) => ({
          index: idx + 1,
          lat: pt.lat,
          lng: pt.lng,
        })),
        geojson: revGeo,
        areaAcres: revArea.acres,
        areaGuntas: Number((revArea.wholeAcres * 40 + revArea.guntas).toFixed(1)),
        revisionNote:
          revisionNote.trim() ||
          'Administrator boundary alignment verification adjustment.',
      });
      setEditingRevision(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save boundary revision.'
      );
    } finally {
      setSavingRevision(false);
    }
  };

  const handleConfirmApprove = async () => {
    setActionError('');
    setActionLoading(true);
    try {
      await onDecision({
        application,
        nextStatus: 'approved',
        note: latestRevision
          ? `Approved with Admin Boundary Revision #${latestRevision.revision_number} preserved alongside original user submission.`
          : 'Approved with user-submitted WGS84 boundary verified on satellite imagery.',
      });
      setShowApproveConfirm(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to approve application.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmReject = async () => {
    setActionError('');
    if (rejectionReason.trim().length < 5) {
      setActionError(
        'Rejection reason is required (please explain why this application is rejected).'
      );
      return;
    }
    setActionLoading(true);
    try {
      await onDecision({
        application,
        nextStatus: 'rejected',
        rejectionReason: rejectionReason.trim(),
      });
      setShowRejectDialog(false);
      setRejectionReason('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to reject application.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateWorkflowStage = async (nextStatus: ApplicationStatus) => {
    setActionError('');
    setActionLoading(true);
    try {
      await onDecision({
        application,
        nextStatus,
        note: `Administrator updated workflow stage to ${nextStatus.replace(/_/g, ' ')}.`,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update application status.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyGeoJson = () => {
    if (!resolvedGeoJson) return;
    navigator.clipboard
      ?.writeText(JSON.stringify(resolvedGeoJson, null, 2))
      .then(() => {
        setCopiedGeoJson(true);
        window.setTimeout(() => setCopiedGeoJson(false), 2000);
      })
      .catch(() => {
        // Clipboard permission unavailable
      });
  };

  const statusHistory = application.status_history ?? [
    {
      status: application.status,
      changed_at: application.application_date || application.created_at,
      changed_by: application.applicant_id || 'applicant',
      changed_by_name: application.applicant_name,
      note: 'Application submitted.',
    },
  ];

  return (
    <section className="space-y-6">
      {/* Top Admin Review Context Bar */}
      <div className="rounded-xl border border-[#CFE3D5] bg-white p-6 dark:border-[#244D3A] dark:bg-[#131B17]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE5] pb-4 dark:border-[#232F28]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                Admin Application Verification
              </span>
              <span className="text-[#CBD3CD] dark:text-[#33443B]">·</span>
              <span className="font-mono text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                {application.application_number}
              </span>
              <LandTechBadge label={application.status} />
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-[#202923] dark:text-[#ECF2EE]">
              Survey No. {application.survey_number} — {application.applicant_name}
            </h2>
            <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              {application.village}, {application.taluk} Taluk, {application.district} District · Submitted{' '}
              {formatDateTime(application.application_date || application.created_at)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBackToApplications}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Survey Applications
            </button>
            {isAdmin && !editingRevision && (
              <button
                type="button"
                onClick={handleStartRevisionEdit}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#174C38]/30 bg-[#EAF3EC] px-3.5 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#DCECE1] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Correct Boundary (New Revision)
              </button>
            )}
            <button
              type="button"
              onClick={onCloseReview}
              aria-label="Exit application review mode"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5EAE5] bg-white text-[#77827B] hover:text-[#202923] dark:border-[#26342C] dark:bg-[#18221D]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Exact Submitted Boundary Satellite Map OR Admin Boundary Revision Editor */}
        <div className="mt-5">
          {editingRevision ? (
            <div className="space-y-4 rounded-xl border border-[#D0E1F2] bg-[#EDF3FA]/45 p-4 dark:border-[#213E5C] dark:bg-[#14273B]/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    Administrator Boundary Correction (Immutable Revision Mode)
                  </h3>
                  <p className="text-xs text-[#525E57] dark:text-[#9AA8A0]">
                    Adjust corners on the satellite map. The applicant's original submitted coordinates remain permanently preserved.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingRevision(false)}
                  className="rounded-lg border border-[#E5EAE5] bg-white px-3 py-1.5 text-xs font-semibold text-[#525E57] hover:text-[#202923] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#A4B3AA]"
                >
                  Cancel Revision
                </button>
              </div>

              <BoundaryMarkingMap
                points={revisionPoints}
                onChangePoints={setRevisionPoints}
                initialCenter={
                  submittedPoints.length > 0
                    ? [submittedPoints[0].lat, submittedPoints[0].lng]
                    : undefined
                }
                initialZoom={18}
                referenceBoundaryGeojson={resolvedGeoJson}
                heightClass="h-[440px]"
              />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label
                    htmlFor="admin-rev-note"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Revision Reason / Verification Note
                  </label>
                  <input
                    id="admin-rev-note"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="e.g. Aligned NE corner stone to match village cadastral road boundary"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingRevision}
                  onClick={() => void handleSaveRevision()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60 whitespace-nowrap"
                >
                  {savingRevision ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Save Boundary Revision
                </button>
              </div>
            </div>
          ) : (
            <AdminVerificationMap
              application={application}
              registeredParcels={registeredParcels}
              latestRevision={latestRevision}
              heightClass="h-[480px]"
            />
          )}
        </div>
      </div>

      {/* COMPLETE APPLICATION DETAILS PANEL — IMMEDIATELY BELOW THE SATELLITE MAP */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Applicant Information + Land Information */}
        <div className="space-y-6 lg:col-span-7">
          {/* Applicant Information */}
          <div className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center gap-2 border-b border-[#E5EAE5] pb-3 dark:border-[#232F28]">
              <User className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
              <h3 className="font-display text-sm font-bold text-[#202923] dark:text-[#ECF2EE]">
                Applicant Information
              </h3>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Applicant Name
                </dt>
                <dd className="mt-0.5 font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  {application.applicant_name || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  User ID
                </dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.applicant_id || 'Unlinked'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Registered Email
                </dt>
                <dd className="mt-0.5 break-all font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.applicant_email || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Contact Number
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.phone || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Application ID
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                  {application.application_number}{' '}
                  <span className="font-normal text-[#77827B]">({application.id})</span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Application Submission Date
                </dt>
                <dd className="mt-0.5 tabular-nums font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {formatDateTime(application.application_date || application.created_at)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Land Information */}
          <div className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center gap-2 border-b border-[#E5EAE5] pb-3 dark:border-[#232F28]">
              <FileText className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
              <h3 className="font-display text-sm font-bold text-[#202923] dark:text-[#ECF2EE]">
                Land Information
              </h3>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Survey Number
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  {application.survey_number}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Village
                </dt>
                <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.village}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Taluk
                </dt>
                <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.taluk}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  District
                </dt>
                <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.district}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Applicant-Declared Land Area
                </dt>
                <dd className="mt-0.5 tabular-nums font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {typeof application.declared_area_acres === 'number' &&
                  application.declared_area_acres > 0
                    ? `${application.declared_area_acres.toFixed(3)} acres`
                    : 'Auto-derived from boundary'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Automatically Calculated Area
                </dt>
                <dd className="mt-0.5 tabular-nums font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                  {computedArea.acres > 0
                    ? `${computedArea.acres.toFixed(3)} ac (${computedArea.formattedAcresGuntas})`
                    : 'Not calculated'}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Ownership Information
                </dt>
                <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                  {application.ownership_details || 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Reason for Survey
                </dt>
                <dd className="mt-0.5 font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  {application.reason}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Additional Information & Documents
                </dt>
                <dd className="mt-0.5 text-[#202923] dark:text-[#ECF2EE]">
                  {application.additional_info || 'No additional remarks'}
                  {application.supporting_documents &&
                    application.supporting_documents.length > 0 && (
                      <span className="mt-1 block text-[11px] text-[#174C38] dark:text-[#B7D9A8]">
                        Attached:{' '}
                        {application.supporting_documents
                          .map((d) => d.name)
                          .join(', ')}
                      </span>
                    )}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Boundary Information Panel */}
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-3 dark:border-[#232F28]">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#fa1515]" />
              <h3 className="font-display text-sm font-bold text-[#202923] dark:text-[#ECF2EE]">
                Boundary Information (Original Submission)
              </h3>
            </div>
            <span className="rounded-md bg-[#FDECEC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]">
              {submittedPoints.length} Points
            </span>
          </div>

          {/* Summary Area Metrics */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-3 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                Calculated Area (Acres & Guntas)
              </p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
                {computedArea.acres.toFixed(3)} ac · {computedArea.formattedAcresGuntas}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-3 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                Total Points / Hectares
              </p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-[#202923] dark:text-[#ECF2EE]">
                {submittedPoints.length} corners · {computedArea.hectares.toFixed(2)} ha
              </p>
            </div>
          </div>

          {/* Numbered Coordinate Table */}
          <div className="mt-4 max-h-[210px] overflow-y-auto rounded-lg border border-[#E5EAE5] dark:border-[#232F28]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#FAFBF9] text-[11px] text-[#77827B] dark:bg-[#18221D] dark:text-[#9AA8A0]">
                <tr className="border-b border-[#E5EAE5] dark:border-[#232F28]">
                  <th className="px-3 py-2 font-medium">Boundary Point</th>
                  <th className="px-3 py-2 font-medium">Latitude</th>
                  <th className="px-3 py-2 font-medium">Longitude</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE5] font-mono tabular-nums dark:divide-[#232F28]">
                {submittedPoints.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-4 text-center font-sans text-[#77827B]">
                      No boundary coordinates attached.
                    </td>
                  </tr>
                ) : (
                  submittedPoints.map((pt, idx) => (
                    <tr key={`${pt.index}-${idx}`}>
                      <td className="px-3 py-1.5 font-semibold text-[#B42318] dark:text-[#FCA5A5]">
                        Point {pt.index || idx + 1}
                      </td>
                      <td className="px-3 py-1.5 text-[#202923] dark:text-[#ECF2EE]">
                        {pt.lat.toFixed(6)}
                      </td>
                      <td className="px-3 py-1.5 text-[#202923] dark:text-[#ECF2EE]">
                        {pt.lng.toFixed(6)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Complete GeoJSON Polygon Viewer */}
          <div className="mt-3.5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowGeoJson((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#174C38] hover:underline dark:text-[#B7D9A8]"
              >
                <Code2 className="h-3.5 w-3.5" />
                {showGeoJson ? 'Hide Complete GeoJSON Polygon' : 'View Complete GeoJSON Polygon'}
              </button>

              {resolvedGeoJson && (
                <button
                  type="button"
                  onClick={handleCopyGeoJson}
                  className="inline-flex items-center gap-1 rounded border border-[#E5EAE5] px-2 py-0.5 text-[11px] font-medium text-[#525E57] hover:text-[#202923] dark:border-[#26342C] dark:text-[#A4B3AA]"
                >
                  <Copy className="h-3 w-3" />
                  {copiedGeoJson ? 'Copied' : 'Copy GeoJSON'}
                </button>
              )}
            </div>

            {showGeoJson && (
              <pre className="mt-2 max-h-44 overflow-auto rounded-lg border border-[#E5EAE5] bg-[#131B17] p-3 font-mono text-[11px] text-[#B7D9A8] dark:border-[#26342C]">
                {resolvedGeoJson
                  ? JSON.stringify(resolvedGeoJson, null, 2)
                  : 'No GeoJSON polygon stored.'}
              </pre>
            )}
          </div>

          {/* Immutable Admin Boundary Revisions List */}
          {revisions.length > 0 && (
            <div className="mt-4 border-t border-[#E5EAE5] pt-3.5 dark:border-[#232F28]">
              <p className="text-xs font-semibold text-[#1E4E79] dark:text-[#93C5FD]">
                Admin Boundary Revisions ({revisions.length}) — Original Submission Preserved
              </p>
              <ul className="mt-2 space-y-2">
                {revisions.map((rev) => (
                  <li
                    key={rev.id}
                    className="rounded-lg border border-[#D0E1F2] bg-[#EDF3FA]/60 px-3 py-2 text-[11px] dark:border-[#213E5C] dark:bg-[#14273B]/50"
                  >
                    <div className="flex items-center justify-between font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      <span>
                        Revision #{rev.revision_number} ·{' '}
                        {rev.calculated_area_acres.toFixed(3)} ac ({rev.boundary_points.length} pts)
                      </span>
                      <span className="font-mono text-[10px] text-[#525E57] dark:text-[#9AA8A0]">
                        {formatDateTime(rev.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#525E57] dark:text-[#9AA8A0]">
                      Admin: {rev.admin_name} ({rev.admin_id})
                      {rev.revision_note ? ` — ${rev.revision_note}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* ADMIN DECISION CONTROLS & COMPLETE STATUS HISTORY */}
      <div className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAE5] pb-4 dark:border-[#232F28]">
          <div>
            <h3 className="font-display text-base font-bold text-[#202923] dark:text-[#ECF2EE]">
              Administrator Decision & Workflow Controls
            </h3>
            <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              Verify satellite boundaries and land records, then approve or reject with an official explanation.
            </p>
          </div>
          <LandTechBadge label={application.status} />
        </div>

        {/* Recorded Decision Banner (when Approved or Rejected) */}
        {application.status === 'rejected' && (
          <div className="mt-4 rounded-xl border border-[#F7C9C6] bg-[#FDECEC]/75 p-4 text-xs text-[#8A1B12] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]">
            <div className="flex items-center gap-2 font-semibold">
              <XCircle className="h-4 w-4 shrink-0" />
              Application Rejected
              {application.reviewed_by_name && (
                <span className="font-normal">
                  by {application.reviewed_by_name} ({application.reviewed_by}) on{' '}
                  {formatDateTime(application.reviewed_at)}
                </span>
              )}
            </div>
            <p className="mt-1.5 font-medium">
              Rejection Reason: {application.rejection_reason || 'No reason recorded.'}
            </p>
          </div>
        )}

        {(application.status === 'approved' ||
          application.status === 'survey_scheduled' ||
          application.status === 'survey_in_progress' ||
          application.status === 'completed') && (
          <div className="mt-4 rounded-xl border border-[#CFE3D5] bg-[#EAF3EC]/70 p-4 text-xs text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Application Approved
              {application.reviewed_by_name && (
                <span className="font-normal">
                  by {application.reviewed_by_name} ({application.reviewed_by}) on{' '}
                  {formatDateTime(application.reviewed_at)}
                </span>
              )}
            </div>
            <p className="mt-1">
              Submitted boundary and {revisions.length} admin{' '}
              {revisions.length === 1 ? 'revision' : 'revisions'} preserved. Applicant has been notified and application is ready for field survey progression.
            </p>
          </div>
        )}

        {/* Authorization Check */}
        {!isAdmin ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#F2E0B6] bg-[#FDF6E4] px-4 py-3 text-xs text-[#8A5A00] dark:border-[#4D3B1A] dark:bg-[#2B2212] dark:text-[#F4CB73]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Only authorized administrators can approve, reject, or revise survey applications.
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Primary Approve / Reject Buttons (locked once decided to prevent duplicate decisions) */}
            {!alreadyDecided ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setShowRejectDialog(false);
                    setShowApproveConfirm(true);
                    setActionError('');
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Application
                </button>

                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setShowApproveConfirm(false);
                    setShowRejectDialog(true);
                    setActionError('');
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-5 text-xs font-semibold text-[#B42318] transition-colors hover:bg-[#FAD6D4] disabled:opacity-60 dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
                >
                  <XCircle className="h-4 w-4" />
                  Reject Application
                </button>

                {application.status === 'pending' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleUpdateWorkflowStage('under_review')}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-4 text-xs font-semibold text-[#202923] hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  >
                    <Clock3 className="h-4 w-4" />
                    Mark Under Review
                  </button>
                )}
              </div>
            ) : (
              /* Workflow progression for approved applications */
              application.status !== 'rejected' &&
              application.status !== 'completed' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    htmlFor="workflow-stage-select"
                    className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Advance Survey Workflow:
                  </label>
                  <select
                    id="workflow-stage-select"
                    value={selectedProgression}
                    onChange={(e) =>
                      setSelectedProgression(e.target.value as ApplicationStatus)
                    }
                    className="h-9 rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  >
                    {WORKFLOW_PROGRESSION_OPTIONS.filter(
                      (opt) => opt.value !== 'under_review'
                    ).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleUpdateWorkflowStage(selectedProgression)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
                  >
                    {actionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Update Status
                  </button>
                </div>
              )
            )}

            {/* Approval Confirmation Dialog (inline, iframe-safe) */}
            {showApproveConfirm && !alreadyDecided && (
              <div
                role="dialog"
                aria-label="Confirm Application Approval"
                className="rounded-xl border border-[#CFE3D5] bg-[#F4F9F5] p-4 dark:border-[#244D3A] dark:bg-[#162920]"
              >
                <p className="text-sm font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                  Confirm Application Approval
                </p>
                <p className="mt-1 text-xs text-[#202923] dark:text-[#ECF2EE]">
                  Approve <strong>{application.application_number}</strong> for Survey No.{' '}
                  <strong>{application.survey_number}</strong> ({application.village},{' '}
                  {computedArea.acres.toFixed(3)} acres)? This will record your Administrator ID ({currentUser.id || 'ADMIN-OFFICE-01'}), timestamp the approval, preserve all boundary data, and notify the applicant.
                </p>
                <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleConfirmApprove()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
                  >
                    {actionLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Confirm Final Approval
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => setShowApproveConfirm(false)}
                    className="inline-flex h-9 items-center rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Rejection Dialog with Mandatory Reason */}
            {showRejectDialog && !alreadyDecided && (
              <div
                role="dialog"
                aria-label="Reject Application With Reason"
                className="rounded-xl border border-[#F7C9C6] bg-[#FDECEC]/65 p-4 dark:border-[#592424] dark:bg-[#381818]/75"
              >
                <p className="text-sm font-semibold text-[#B42318] dark:text-[#FCA5A5]">
                  Reject Survey Application — Reason Required
                </p>
                <p className="mt-0.5 text-xs text-[#525E57] dark:text-[#E5B4B4]">
                  Explain clearly why {application.application_number} is being rejected. This reason is permanently saved in Supabase and displayed to the applicant in My Applications.
                </p>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Enter specific reason (e.g., Marked boundary overlaps neighboring Survey No. 123/1 along eastern road; please correct corners and resubmit)..."
                  className="mt-2.5 w-full rounded-lg border border-[#F7C9C6] bg-white p-3 text-xs text-[#202923] placeholder:text-[#96A099] focus:border-[#B42318] focus:outline-none dark:border-[#6E2D2D] dark:bg-[#131B17] dark:text-[#ECF2EE]"
                />
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={actionLoading || rejectionReason.trim().length < 5}
                    onClick={() => void handleConfirmReject()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#B42318] px-4 text-xs font-semibold text-white hover:bg-[#911C13] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {actionLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    Confirm Rejection
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => {
                      setShowRejectDialog(false);
                      setRejectionReason('');
                      setActionError('');
                    }}
                    className="inline-flex h-9 items-center rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {actionError && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 py-2 text-xs text-[#B42318] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {actionError}
              </p>
            )}
          </div>
        )}

        {/* Complete Application Status History Timeline */}
        <div className="mt-6 border-t border-[#E5EAE5] pt-5 dark:border-[#232F28]">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
            <h4 className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
              Complete Application Status History ({statusHistory.length})
            </h4>
          </div>

          <ol className="mt-3 space-y-2.5">
            {statusHistory.map((entry, idx) => (
              <li
                key={`${entry.changed_at}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 py-2.5 text-xs dark:border-[#232F28] dark:bg-[#18221D]"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <LandTechBadge label={entry.status} />
                    <span className="font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {entry.changed_by_name || entry.changed_by}
                    </span>
                    <span className="font-mono text-[10px] text-[#77827B] dark:text-[#9AA8A0]">
                      ({entry.changed_by})
                    </span>
                  </div>
                  {entry.note && (
                    <p className="text-[11px] text-[#525E57] dark:text-[#A4B3AA]">
                      {entry.note}
                    </p>
                  )}
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                  {formatDateTime(entry.changed_at)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
