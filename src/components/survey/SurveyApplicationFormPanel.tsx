import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  Edit3,
  FileText,
  Loader2,
  Lock,
  MapPin,
  MapPinned,
  Paperclip,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  SupportingDocumentMeta,
  SurveyApplicationInput,
  SurveyApplicationRecord,
  SurveyRequestReason,
} from '../../types';
import {
  type BoundaryPoint,
  buildBoundaryGeoJson,
  calculateGeodesicLandArea,
  validateBoundaryPolygon,
} from '../../utils/geospatial';
import { BoundaryMarkingMap } from '../map/BoundaryMarkingMap';

interface SurveyApplicationFormPanelProps {
  initialSurveyNumber: string;
  initialVillage?: string;
  initialTaluk?: string;
  initialDistrict?: string;
  initialApplicantEmail?: string;
  initialCenter?: [number, number];
  referenceBoundaryGeojson?: unknown;
  parcelId?: string | null;
  onSubmitApplication: (
    input: SurveyApplicationInput
  ) => Promise<SurveyApplicationRecord>;
  onCancel: () => void;
  onViewApplications: () => void;
}

type WorkflowStage = 'mark' | 'details' | 'review';

const SURVEY_TYPES: Array<{
  value: SurveyRequestReason;
  title: string;
  description: string;
  icon: typeof MapPinned;
}> = [
  {
    value: 'New survey',
    title: 'New Land Survey',
    description: 'Survey land without an available record.',
    icon: MapPinned,
  },
  {
    value: 'Resurvey',
    title: 'Resurvey',
    description: 'Recheck existing land measurements.',
    icon: Compass,
  },
  {
    value: 'Boundary dispute',
    title: 'Boundary Dispute',
    description: 'Request a review of disputed boundaries.',
    icon: ShieldCheck,
  },
  {
    value: 'Correction of land records',
    title: 'Record Correction',
    description: 'Request a review of incorrect land details.',
    icon: FileText,
  },
];

const OWNERSHIP_TYPES = [
  'Self-owned (Pattadar / Single Khata)',
  'Joint Khata / Co-owner',
  'Ancestral / Inherited Land',
  'Purchased (Sale Deed / Mutation Pending)',
  'Authorized Family Representative / Lessee',
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SurveyApplicationFormPanel({
  initialSurveyNumber,
  initialVillage = '',
  initialTaluk = '',
  initialDistrict = '',
  initialApplicantEmail = '',
  initialCenter,
  referenceBoundaryGeojson = null,
  parcelId = null,
  onSubmitApplication,
  onCancel,
  onViewApplications,
}: SurveyApplicationFormPanelProps) {
  // Stage 1: Satellite Boundary Marking (ALWAYS FIRST)
  // Stage 2: Application Form BELOW / AFTER Boundary Marking
  // Stage 3: Final Boundary Preview & Submission
  const [stage, setStage] = useState<WorkflowStage>('mark');
  const [boundaryPoints, setBoundaryPoints] = useState<BoundaryPoint[]>([]);

  // Form fields
  const [surveyNumber, setSurveyNumber] = useState(initialSurveyNumber);
  const [unlockSurveyEdit, setUnlockSurveyEdit] = useState(
    !initialSurveyNumber.trim()
  );
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState(initialApplicantEmail);
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState(initialVillage);
  const [taluk, setTaluk] = useState(initialTaluk);
  const [district, setDistrict] = useState(initialDistrict);
  const [ownershipType, setOwnershipType] = useState(OWNERSHIP_TYPES[0]);
  const [khataReference, setKhataReference] = useState('');
  const [reason, setReason] = useState<SurveyRequestReason>(
    parcelId ? 'Resurvey' : 'New survey'
  );
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [documents, setDocuments] = useState<SupportingDocumentMeta[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRecord, setSubmittedRecord] =
    useState<SurveyApplicationRecord | null>(null);

  // Sync survey number when user searches a different unregistered survey number
  useEffect(() => {
    setSurveyNumber(initialSurveyNumber);
    setUnlockSurveyEdit(!initialSurveyNumber.trim());
  }, [initialSurveyNumber]);

  const validation = useMemo(
    () => validateBoundaryPolygon(boundaryPoints),
    [boundaryPoints]
  );

  const calculatedArea = useMemo(
    () =>
      validation.valid
        ? calculateGeodesicLandArea(boundaryPoints)
        : calculateGeodesicLandArea([]),
    [boundaryPoints, validation.valid]
  );

  const boundaryGeoJson = useMemo(() => {
    if (!validation.valid) return null;
    return buildBoundaryGeoJson(boundaryPoints, {
      survey_number: surveyNumber.trim() || 'Pending Assignment',
      area_acres: calculatedArea.acres,
      area_guntas: calculatedArea.guntas,
      formatted_area: calculatedArea.formattedAcresGuntas,
    });
  }, [
    boundaryPoints,
    validation.valid,
    surveyNumber,
    calculatedArea.acres,
    calculatedArea.guntas,
    calculatedArea.formattedAcresGuntas,
  ]);

  const combinedOwnershipDetails = useMemo(() => {
    const khata = khataReference.trim();
    return khata ? `${ownershipType} · Ref: ${khata}` : ownershipType;
  }, [ownershipType, khataReference]);

  const handleCompleteBoundary = () => {
    setErrorMsg('');
    if (!validation.valid) {
      setErrorMsg(
        validation.reason ||
          'Please mark a valid land boundary with at least 3 corners before continuing.'
      );
      return;
    }
    setStage('details');
  };

  const handleFileSelection = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const added: SupportingDocumentMeta[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.size > 10 * 1024 * 1024) {
        setErrorMsg(`"${f.name}" exceeds the 10 MB per-file limit.`);
        continue;
      }
      const safeName = f.name.replace(/[^\w.\-\s()]/g, '_').slice(0, 120);
      added.push({
        name: safeName,
        sizeBytes: f.size,
        mimeType: f.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
      });
    }

    setDocuments((prev) => [...prev, ...added].slice(0, 5));
    e.target.value = '';
  };

  const handleRemoveDocument = (index: number) => {
    setDocuments((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleContinueToReview = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!validation.valid || !boundaryGeoJson) {
      setErrorMsg(
        'Your land boundary is incomplete or invalid. Return to the satellite map to fix it.'
      );
      return;
    }
    if (!applicantName.trim()) {
      setErrorMsg('Please enter the applicant full name.');
      return;
    }
    if (phone.length !== 10) {
      setErrorMsg('Please enter a valid 10-digit mobile contact number.');
      return;
    }
    if (!village.trim() || !taluk.trim() || !district.trim()) {
      setErrorMsg('Please enter Village, Taluk, and District.');
      return;
    }

    setStage('review');
  };

  const handleFinalSubmit = async () => {
    if (submitting) return;
    setErrorMsg('');
    if (!validation.valid || !boundaryGeoJson) {
      setErrorMsg(
        'Cannot submit: mark at least 3 valid, non-overlapping boundary corners on the satellite map.'
      );
      setStage('mark');
      return;
    }

    setSubmitting(true);
    try {
      const created = await onSubmitApplication({
        applicant_name: applicantName.trim(),
        applicant_email: applicantEmail.trim() || undefined,
        phone,
        survey_number: surveyNumber.trim() || 'Pending Assignment',
        village: village.trim(),
        taluk: taluk.trim(),
        district: district.trim(),
        application_type: reason === 'Resurvey' ? 'resurvey' : 'new_survey',
        reason,
        parcel_id: parcelId,
        boundary_points: boundaryPoints.map((pt, idx) => ({
          index: idx + 1,
          lat: pt.lat,
          lng: pt.lng,
        })),
        boundary_geojson: boundaryGeoJson,
        calculated_area_acres: calculatedArea.acres,
        calculated_area_guntas: Number(
          (calculatedArea.wholeAcres * 40 + calculatedArea.guntas).toFixed(1)
        ),
        ownership_details: combinedOwnershipDetails,
        additional_info: additionalInfo.trim() || undefined,
        supporting_documents: documents,
      });
      setSubmittedRecord(created);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to submit survey application. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Submission Confirmation Receipt
  if (submittedRecord) {
    return (
      <section className="rounded-xl border border-[#CFE3D5] bg-white p-6 dark:border-[#244D3A] dark:bg-[#131B17]">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#202923] dark:text-[#ECF2EE]">
              Survey application submitted
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
              Your land survey application, marked WGS84 boundary polygon ({boundaryPoints.length} corners), and calculated area have been saved with status <strong>Pending</strong> for officer verification.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 sm:grid-cols-3 dark:border-[#232F28] dark:bg-[#18221D]">
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Application number
            </span>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#174C38] dark:text-[#B7D9A8]">
              {submittedRecord.application_number}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Survey number
            </span>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
              {submittedRecord.survey_number}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Calculated land area
            </span>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
              {calculatedArea.acres.toFixed(3)} acres ({calculatedArea.formattedAcresGuntas})
            </p>
          </div>
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Applicant
            </span>
            <p className="mt-0.5 text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
              {submittedRecord.applicant_name}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Location
            </span>
            <p className="mt-0.5 text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
              {submittedRecord.village}, {submittedRecord.taluk}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
              Initial status
            </span>
            <p className="mt-0.5 text-sm font-semibold text-[#8A5A00] dark:text-[#F4CB73]">
              Pending Verification
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onViewApplications}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D]"
          >
            View Survey Applications
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
          >
            Back to Land Explorer
          </button>
        </div>
      </section>
    );
  }

  const inputClass =
    'mt-1.5 h-10 w-full rounded-lg border border-[#E5EAE5] bg-white px-3.5 text-sm text-[#202923] placeholder:text-[#96A099] transition-colors focus:border-[#174C38] focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] dark:placeholder:text-[#718178] dark:focus:border-[#8BAF96]';

  const steps: Array<{ id: WorkflowStage; num: number; title: string; subtitle: string }> = [
    {
      id: 'mark',
      num: 1,
      title: 'Mark Land on Satellite Map',
      subtitle: 'Draw corners & auto-calculate area',
    },
    {
      id: 'details',
      num: 2,
      title: 'Application Details',
      subtitle: 'Applicant, location & ownership',
    },
    {
      id: 'review',
      num: 3,
      title: 'Preview & Submit',
      subtitle: 'Verify polygon & save record',
    },
  ];

  const stageOrder: Record<WorkflowStage, number> = {
    mark: 0,
    details: 1,
    review: 2,
  };

  return (
    <section className="overflow-hidden rounded-xl border border-[#CFE3D5] bg-white shadow-xs dark:border-[#244D3A] dark:bg-[#131B17]">
      {/* Section Header + 3-Step Workflow Bar */}
      <div className="border-b border-[#E5EAE5] bg-[#FAFBF9] px-6 py-5 dark:border-[#232F28] dark:bg-[#18221D]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                Apply for Land Survey
              </span>
              {surveyNumber.trim() && (
                <span className="rounded-md border border-[#CFE3D5] bg-[#EAF3EC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
                  Survey No. {surveyNumber.trim()}
                </span>
              )}
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[#202923] dark:text-[#ECF2EE]">
              {stage === 'mark'
                ? 'Step 1: Mark Your Agricultural Land Boundary on Satellite Map'
                : stage === 'details'
                  ? 'Step 2: Complete Survey Application Details'
                  : 'Step 3: Review Marked Boundary & Submit Application'}
            </h2>
            <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              {stage === 'mark'
                ? 'Locate your parcel on the satellite map and click each corner. Land area is calculated automatically before you fill in the form.'
                : stage === 'details'
                  ? 'Your survey number and calculated land area are automatically filled in. Complete the remaining applicant and ownership details.'
                  : 'Verify the closed satellite polygon, WGS84 corner coordinates, calculated area, and applicant details before final submission.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E5EAE5] bg-white px-3 py-1.5 text-xs font-semibold text-[#525E57] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#A4B3AA]"
          >
            Close Application
          </button>
        </div>

        {/* 3-Step Indicator */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {steps.map((step) => {
            const isActive = stage === step.id;
            const isCompleted = stageOrder[stage] > stageOrder[step.id];
            const canClick =
              step.id === 'mark' ||
              (step.id === 'details' && validation.valid);

            return (
              <button
                key={step.id}
                type="button"
                disabled={!canClick}
                onClick={() => {
                  if (canClick) {
                    setErrorMsg('');
                    setStage(step.id);
                  }
                }}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  isActive
                    ? 'border-[#174C38] bg-[#EAF3EC]/65 dark:border-[#8BAF96] dark:bg-[#1A2E23]'
                    : isCompleted
                      ? 'border-[#CFE3D5] bg-white hover:border-[#8BAF96] dark:border-[#244D3A] dark:bg-[#131B17]'
                      : 'border-[#E5EAE5] bg-white/75 opacity-75 dark:border-[#26342C] dark:bg-[#131B17]/75'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isCompleted || isActive
                      ? 'bg-[#174C38] text-white'
                      : 'bg-[#F0F4F1] text-[#525E57] dark:bg-[#1E2A23] dark:text-[#9AA8A0]'
                  }`}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5" /> : step.num}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    {step.title}
                  </p>
                  <p className="truncate text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    {step.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* STAGE 1: INTERACTIVE SATELLITE MAP FIRST */}
      {stage === 'mark' && (
        <div className="p-6">
          <BoundaryMarkingMap
            points={boundaryPoints}
            onChangePoints={(next) => {
              setBoundaryPoints(next);
              setErrorMsg('');
            }}
            initialCenter={initialCenter}
            referenceBoundaryGeojson={referenceBoundaryGeojson}
            heightClass="h-[460px]"
          />

          {errorMsg && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 py-2 text-xs text-[#B42318] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
            >
              {errorMsg}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAE5] pt-4 dark:border-[#232F28]">
            <p className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
              {validation.valid ? (
                <span className="font-medium text-[#174C38] dark:text-[#B7D9A8]">
                  Boundary ready: {boundaryPoints.length} corners ·{' '}
                  {calculatedArea.acres.toFixed(3)} acres ({calculatedArea.formattedAcresGuntas})
                </span>
              ) : (
                <span>
                  {validation.reason ||
                    'Click at least 3 corners on the satellite map to form a closed land boundary.'}
                </span>
              )}
            </p>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex h-10 items-center rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCompleteBoundary}
                disabled={!validation.valid}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Complete Boundary & Continue to Form
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2: APPLICATION FORM BELOW THE COMPLETED BOUNDARY */}
      {stage === 'details' && (
        <div className="p-6">
          {/* Compact Completed Boundary Banner with quick "Edit Boundary" action */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CFE3D5] bg-[#F4F9F5] px-4 py-3.5 dark:border-[#244D3A] dark:bg-[#162920]">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#174C38] text-white">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                  Satellite Boundary Marked ({boundaryPoints.length} WGS84 corners)
                </p>
                <p className="mt-0.5 text-xs text-[#202923] dark:text-[#ECF2EE]">
                  Auto-calculated area:{' '}
                  <strong className="tabular-nums">
                    {calculatedArea.acres.toFixed(3)} acres
                  </strong>{' '}
                  ({calculatedArea.formattedAcresGuntas} · {calculatedArea.hectares.toFixed(2)} ha)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setStage('mark');
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#174C38]/30 bg-white px-3 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#8BAF96]/30 dark:bg-[#131B17] dark:text-[#B7D9A8]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Boundary on Map
            </button>
          </div>

          <form onSubmit={handleContinueToReview} noValidate className="space-y-6">
            {/* Applicant & Land Location */}
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                <Users className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                Applicant & Land Details
              </div>

              <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                {/* Survey Number (auto-populated from Land Explorer) */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="app-survey"
                      className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                    >
                      Survey Number
                    </label>
                    {!unlockSurveyEdit && surveyNumber.trim() && (
                      <button
                        type="button"
                        onClick={() => setUnlockSurveyEdit(true)}
                        className="text-[11px] font-medium text-[#174C38] hover:underline dark:text-[#B7D9A8]"
                      >
                        Change
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="app-survey"
                      value={surveyNumber}
                      readOnly={!unlockSurveyEdit}
                      onChange={(e) => setSurveyNumber(e.target.value)}
                      placeholder="e.g. 124/3"
                      className={`${inputClass} font-mono ${
                        !unlockSurveyEdit
                          ? 'bg-[#F4F7F4] pr-28 text-[#174C38] dark:bg-[#18241E] dark:text-[#B7D9A8]'
                          : ''
                      }`}
                    />
                    {!unlockSurveyEdit && (
                      <span className="pointer-events-none absolute top-[14px] right-3 inline-flex items-center gap-1 text-[11px] font-medium text-[#77827B] dark:text-[#9AA8A0]">
                        <Lock className="h-3 w-3" />
                        Auto-filled
                      </span>
                    )}
                  </div>
                </div>

                {/* Automatically Calculated Land Area (Acres + Guntas) */}
                <div>
                  <label
                    htmlFor="app-area"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Land Area (Acres) — Auto-Calculated
                  </label>
                  <div className="relative">
                    <input
                      id="app-area"
                      readOnly
                      value={`${calculatedArea.acres.toFixed(3)} acres (${calculatedArea.formattedAcresGuntas})`}
                      className={`${inputClass} bg-[#F4F9F5] font-semibold tabular-nums text-[#174C38] dark:bg-[#162920] dark:text-[#B7D9A8]`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Computed automatically from your marked boundary. Edit map points to adjust.
                  </p>
                </div>

                {/* Applicant Name */}
                <div>
                  <label
                    htmlFor="app-name"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Applicant Name <span className="text-[#174C38] dark:text-[#B7D9A8]">*</span>
                  </label>
                  <input
                    id="app-name"
                    required
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="Enter applicant's full name"
                    className={inputClass}
                  />
                </div>

                {/* Contact Number */}
                <div>
                  <label
                    htmlFor="app-phone"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Contact Number <span className="text-[#174C38] dark:text-[#B7D9A8]">*</span>
                  </label>
                  <input
                    id="app-phone"
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                    placeholder="10-digit mobile number"
                    className={`${inputClass} tabular-nums`}
                  />
                </div>

                {/* Applicant Registered Email */}
                <div>
                  <label
                    htmlFor="app-email"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Registered Email
                  </label>
                  <input
                    id="app-email"
                    type="email"
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="applicant@example.com"
                    className={inputClass}
                  />
                </div>

                {/* Village */}
                <div>
                  <label
                    htmlFor="app-village"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Village <span className="text-[#174C38] dark:text-[#B7D9A8]">*</span>
                  </label>
                  <input
                    id="app-village"
                    required
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="Enter village name"
                    className={inputClass}
                  />
                </div>

                {/* Taluk */}
                <div>
                  <label
                    htmlFor="app-taluk"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Taluk <span className="text-[#174C38] dark:text-[#B7D9A8]">*</span>
                  </label>
                  <input
                    id="app-taluk"
                    required
                    value={taluk}
                    onChange={(e) => setTaluk(e.target.value)}
                    placeholder="Enter taluk"
                    className={inputClass}
                  />
                </div>

                {/* District */}
                <div>
                  <label
                    htmlFor="app-district"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    District <span className="text-[#174C38] dark:text-[#B7D9A8]">*</span>
                  </label>
                  <input
                    id="app-district"
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g. Bengaluru Rural, Tumakuru"
                    className={inputClass}
                  />
                </div>

                {/* Ownership Details */}
                <div>
                  <label
                    htmlFor="app-ownership-type"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Ownership Details
                  </label>
                  <select
                    id="app-ownership-type"
                    value={ownershipType}
                    onChange={(e) => setOwnershipType(e.target.value)}
                    className={inputClass}
                  >
                    {OWNERSHIP_TYPES.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="app-khata"
                    className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    RTC / Khata / Pahani Reference (Optional)
                  </label>
                  <input
                    id="app-khata"
                    value={khataReference}
                    onChange={(e) => setKhataReference(e.target.value)}
                    placeholder="e.g. Khata No. 418, MR No. H12/2024-25"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            {/* Reason for Survey */}
            <div className="border-t border-[#E5EAE5] pt-5 dark:border-[#232F28]">
              <p className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Reason for Survey
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SURVEY_TYPES.map((type) => {
                  const Icon = type.icon;
                  const selected = reason === type.value;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setReason(type.value)}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-[#174C38] bg-[#F4F9F5] dark:border-[#8BAF96] dark:bg-[#1A2E23]'
                          : 'border-[#E5EAE5] bg-white hover:border-[#C5D2C8] dark:border-[#26342C] dark:bg-[#18221D]'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          selected
                            ? 'bg-[#174C38] text-white'
                            : 'bg-[#F4F7F4] text-[#77827B] dark:bg-[#223028] dark:text-[#9AA8A0]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                          {type.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
                          {type.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Additional Required Information + Supporting Documents */}
            <div className="grid grid-cols-1 gap-5 border-t border-[#E5EAE5] pt-5 sm:grid-cols-2 dark:border-[#232F28]">
              <div>
                <label
                  htmlFor="app-notes"
                  className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]"
                >
                  Additional Required Information
                </label>
                <textarea
                  id="app-notes"
                  rows={4}
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  placeholder="Nearby landmarks, adjoining survey numbers, boundary stones, or field access instructions..."
                  className="mt-1.5 w-full rounded-lg border border-[#E5EAE5] bg-white p-3 text-sm text-[#202923] placeholder:text-[#96A099] focus:border-[#174C38] focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Supporting Documents (Optional)
                </span>
                <p className="mt-0.5 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  Attach RTC/Pahani, Mutation Extract, Sale Deed, or ID copy (PDF, JPG, PNG · up to 5 files).
                </p>

                <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#C5D2C8] bg-[#FAFBF9] px-4 py-3 text-xs font-semibold text-[#174C38] transition-colors hover:border-[#174C38] hover:bg-[#EAF3EC]/50 dark:border-[#2F4136] dark:bg-[#18221D] dark:text-[#B7D9A8]">
                  <Upload className="h-4 w-4" />
                  Select Supporting Documents
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={handleFileSelection}
                    className="sr-only"
                  />
                </label>

                {documents.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {documents.map((doc, idx) => (
                      <li
                        key={`${doc.name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EAE5] bg-white px-3 py-1.5 text-xs dark:border-[#26342C] dark:bg-[#131B17]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#174C38] dark:text-[#B7D9A8]" />
                          <span className="truncate font-medium text-[#202923] dark:text-[#ECF2EE]">
                            {doc.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-[#77827B]">
                            ({formatFileSize(doc.sizeBytes)})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDocument(idx)}
                          aria-label={`Remove ${doc.name}`}
                          className="rounded p-1 text-[#77827B] hover:text-[#B42318]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 py-2 text-xs text-[#B42318] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
              >
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAE5] pt-4 dark:border-[#232F28]">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStage('mark');
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Edit Boundary
              </button>

              <button
                type="submit"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D]"
              >
                Review Boundary & Application
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STAGE 3: FINAL BOUNDARY PREVIEW & SUBMISSION */}
      {stage === 'review' && (
        <div className="space-y-6 p-6">
          {/* Read-only completed satellite polygon preview */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Final Land Boundary Preview (WGS84 / EPSG:4326)
              </h3>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStage('mark');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#174C38] hover:underline dark:text-[#B7D9A8]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Boundary Points
              </button>
            </div>

            <BoundaryMarkingMap
              points={boundaryPoints}
              onChangePoints={setBoundaryPoints}
              initialCenter={initialCenter}
              referenceBoundaryGeojson={referenceBoundaryGeojson}
              readOnly
              heightClass="h-[340px]"
            />
          </div>

          {/* Coordinates Table + Entered Details Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Marked Coordinates List */}
            <div className="rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D] lg:col-span-5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Marked Boundary Coordinates
                </h4>
                <span className="font-mono text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                  EPSG:4326 · {boundaryPoints.length} corners
                </span>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAE5] text-[11px] text-[#77827B] dark:border-[#26342C] dark:text-[#9AA8A0]">
                      <th className="pb-2 font-medium">Corner</th>
                      <th className="pb-2 font-medium">Latitude</th>
                      <th className="pb-2 font-medium">Longitude</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAE5] font-mono tabular-nums dark:divide-[#232F28]">
                    {boundaryPoints.map((pt, idx) => (
                      <tr key={pt.id}>
                        <td className="py-1.5 font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                          #{idx + 1}
                        </td>
                        <td className="py-1.5 text-[#202923] dark:text-[#ECF2EE]">
                          {pt.lat.toFixed(6)}
                        </td>
                        <td className="py-1.5 text-[#202923] dark:text-[#ECF2EE]">
                          {pt.lng.toFixed(6)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Application Summary */}
            <div className="rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D] lg:col-span-7">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Application Details Summary
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setStage('details');
                  }}
                  className="text-xs font-semibold text-[#174C38] hover:underline dark:text-[#B7D9A8]"
                >
                  Edit Details
                </button>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 text-xs">
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Survey Number
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    {surveyNumber.trim() || 'Pending Assignment'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Calculated Area
                  </dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
                    {calculatedArea.acres.toFixed(3)} ac ({calculatedArea.formattedAcresGuntas})
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Applicant Name
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    {applicantName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Contact Number
                  </dt>
                  <dd className="mt-0.5 font-mono text-[#202923] dark:text-[#ECF2EE]">
                    {phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Village / Taluk / District
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                    {village}, {taluk}, {district}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Reason for Survey
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                    {reason}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Ownership Details
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                    {combinedOwnershipDetails}
                  </dd>
                </div>
                {additionalInfo.trim() && (
                  <div className="col-span-2">
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Additional Information
                    </dt>
                    <dd className="mt-0.5 text-[#202923] dark:text-[#ECF2EE]">
                      {additionalInfo.trim()}
                    </dd>
                  </div>
                )}
                <div className="col-span-2">
                  <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                    Supporting Documents
                  </dt>
                  <dd className="mt-0.5 text-[#202923] dark:text-[#ECF2EE]">
                    {documents.length > 0
                      ? documents.map((d) => d.name).join(', ')
                      : 'None attached'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 py-2 text-xs text-[#B42318] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAE5] pt-4 dark:border-[#232F28]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStage('mark')}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Boundary
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStage('details')}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Edit Form
              </button>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleFinalSubmit()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] disabled:opacity-65"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving Boundary & Application...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  Submit Survey Application
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
