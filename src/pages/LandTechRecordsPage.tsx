import { FormEvent, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Edit3,
  History,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  acresToHectares,
  calculatePolygonAreaAcres,
  coordinatesToGeoJson,
} from '../data/landRecords';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { fetchParcelBoundaryRevisionsService } from '../services/landParcelsService';
import type {
  LandParcelRecord,
  ParcelBoundaryRevision,
  UserProfile,
  VerificationStatus,
} from '../types';
import { extractPolygonRingFromGeoJson } from '../utils/geospatial';
import { BoundaryMiniMap } from '../components/BoundaryMiniMap';
import { LandTechBadge } from '../components/LandTechBadge';

interface LandTechRecordsPageProps {
  parcels: LandParcelRecord[];
  currentUser: UserProfile;
  loading?: boolean;
  onRefresh?: () => void;
  onExploreParcel: (surveyNumber: string) => void;
  onVerifyParcel: (id: string) => Promise<void>;
  onAddParcel: (
    parcel: Omit<LandParcelRecord, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateParcel: (params: {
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
  }) => Promise<void>;
  onDeleteParcel: (id: string) => Promise<void>;
}

const STATUS_OPTIONS: Array<'All' | VerificationStatus> = [
  'All',
  'Verified',
  'Pending Verification',
  'Survey Completed',
  'Newly Registered',
];

export function LandTechRecordsPage({
  parcels,
  currentUser,
  loading = false,
  onRefresh,
  onExploreParcel,
  onVerifyParcel,
  onAddParcel,
  onUpdateParcel,
  onDeleteParcel,
}: LandTechRecordsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | VerificationStatus>(
    'All'
  );
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  // Registration modal form state
  const [regMode, setRegMode] = useState<'existing' | 'new_without_survey'>(
    'existing'
  );
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [surveyNumber, setSurveyNumber] = useState('');
  const [village, setVillage] = useState('');
  const [taluk, setTaluk] = useState('');
  const [district, setDistrict] = useState('Bengaluru Rural');
  const [areaAcres, setAreaAcres] = useState('');
  const [landType, setLandType] = useState('Agricultural · Irrigated');
  const [points, setPoints] = useState<Array<{ lat: number; lng: number }>>([
    { lat: 13.0841, lng: 77.5902 },
    { lat: 13.0843, lng: 77.5916 },
    { lat: 13.0832, lng: 77.5918 },
    { lat: 13.083, lng: 77.5904 },
  ]);
  const [formError, setFormError] = useState('');
  const [savingRegister, setSavingRegister] = useState(false);

  // Edit Parcel & Boundary modal state
  const [editingParcel, setEditingParcel] = useState<LandParcelRecord | null>(
    null
  );
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editOwnerPhone, setEditOwnerPhone] = useState('');
  const [editSurveyNumber, setEditSurveyNumber] = useState('');
  const [editVillage, setEditVillage] = useState('');
  const [editTaluk, setEditTaluk] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editAreaAcres, setEditAreaAcres] = useState('');
  const [editLandType, setEditLandType] = useState('Agricultural · Irrigated');
  const [editStatus, setEditStatus] =
    useState<VerificationStatus>('Pending Verification');
  const [editNotes, setEditNotes] = useState('');
  const [editPoints, setEditPoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const [editRevisionNote, setEditRevisionNote] = useState('');
  const [editRevisions, setEditRevisions] = useState<ParcelBoundaryRevision[]>([]);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parcels.filter((item) => {
      if (statusFilter !== 'All' && item.verificationStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.surveyNumber.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q) ||
        item.village.toLowerCase().includes(q) ||
        item.taluk.toLowerCase().includes(q) ||
        item.district.toLowerCase().includes(q)
      );
    });
  }, [parcels, search, statusFilter]);

  const totalArea = useMemo(
    () => filtered.reduce((sum, item) => sum + item.areaAcres, 0),
    [filtered]
  );

  const computedArea = useMemo(() => calculatePolygonAreaAcres(points), [points]);
  const editComputedArea = useMemo(
    () => calculatePolygonAreaAcres(editPoints),
    [editPoints]
  );

  const canAdminMutate = !isSupabaseConfigured || Boolean(currentUser.isAdmin);

  const openEditModal = (parcel: LandParcelRecord) => {
    setEditingParcel(parcel);
    setEditOwnerName(parcel.ownerName);
    setEditOwnerPhone(parcel.ownerPhone || '');
    setEditSurveyNumber(parcel.surveyNumber);
    setEditVillage(parcel.village);
    setEditTaluk(parcel.taluk);
    setEditDistrict(parcel.district);
    setEditAreaAcres(String(parcel.areaAcres));
    setEditLandType(parcel.landType || 'Agricultural · Irrigated');
    setEditStatus(parcel.verificationStatus);
    setEditNotes(parcel.notes || '');
    setEditRevisionNote('');
    setEditError('');

    const extracted =
      parcel.boundaryPoints && parcel.boundaryPoints.length >= 3
        ? parcel.boundaryPoints.map((pt) => ({ lat: pt.lat, lng: pt.lng }))
        : extractPolygonRingFromGeoJson(parcel.boundaryGeojson).map((pt) => ({
            lat: pt.lat,
            lng: pt.lng,
          }));
    setEditPoints(extracted);
    setEditRevisions(parcel.boundaryRevisions ?? []);

    if (isSupabaseConfigured) {
      fetchParcelBoundaryRevisionsService(parcel.id)
        .then((revs) => setEditRevisions(revs))
        .catch(() => {
          // Table may not be migrated yet; keep empty list
        });
    }
  };

  const handleCreateParcel = async (e: FormEvent) => {
    e.preventDefault();
    if (savingRegister) return;
    setFormError('');

    if (!ownerName.trim() || !village.trim() || !taluk.trim() || !district.trim()) {
      setFormError('Please fill in owner name, village, taluk, and district.');
      return;
    }
    if (regMode === 'existing' && !surveyNumber.trim()) {
      setFormError('Survey number is required for existing land.');
      return;
    }
    const parsedArea = parseFloat(areaAcres) || computedArea;
    if (!parsedArea || parsedArea <= 0) {
      setFormError('Enter a valid land area in acres or plot boundary vertices.');
      return;
    }
    if (points.length < 3) {
      setFormError('Plot at least 3 boundary points on the map.');
      return;
    }

    const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    const resolvedSurvey =
      regMode === 'new_without_survey'
        ? surveyNumber.trim() || 'Pending Assignment'
        : surveyNumber.trim();

    setSavingRegister(true);
    try {
      await onAddParcel({
        surveyNumber: resolvedSurvey,
        village: village.trim(),
        taluk: taluk.trim(),
        district: district.trim(),
        state: 'Karnataka',
        ownerName: ownerName.trim(),
        ownerPhone: ownerPhone.trim() || undefined,
        areaAcres: Number(parsedArea.toFixed(2)),
        landType,
        surveyDate: new Date().toISOString().slice(0, 10),
        verificationStatus:
          regMode === 'new_without_survey'
            ? 'Newly Registered'
            : 'Pending Verification',
        latitude: Number(avgLat.toFixed(6)),
        longitude: Number(avgLng.toFixed(6)),
        boundaryPoints: points.map((pt, idx) => ({
          index: idx + 1,
          lat: pt.lat,
          lng: pt.lng,
        })),
        boundaryGeojson: coordinatesToGeoJson(points, {
          survey_number: resolvedSurvey,
          owner_name: ownerName.trim(),
        }),
      });

      setOwnerName('');
      setOwnerPhone('');
      setSurveyNumber('');
      setVillage('');
      setTaluk('');
      setAreaAcres('');
      setShowRegisterModal(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save land parcel.'
      );
    } finally {
      setSavingRegister(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingParcel || savingEdit) return;
    setEditError('');

    if (
      !editOwnerName.trim() ||
      !editVillage.trim() ||
      !editTaluk.trim() ||
      !editDistrict.trim()
    ) {
      setEditError('Owner name, village, taluk, and district are required.');
      return;
    }

    const parsedArea = parseFloat(editAreaAcres) || editComputedArea;
    if (!parsedArea || parsedArea <= 0) {
      setEditError('Enter a valid area in acres.');
      return;
    }

    const hasBoundary = editPoints.length >= 3;
    const nextLat = hasBoundary
      ? editPoints.reduce((s, p) => s + p.lat, 0) / editPoints.length
      : editingParcel.latitude;
    const nextLng = hasBoundary
      ? editPoints.reduce((s, p) => s + p.lng, 0) / editPoints.length
      : editingParcel.longitude;

    const nextGeoJson = hasBoundary
      ? coordinatesToGeoJson(editPoints, {
          survey_number: editSurveyNumber.trim() || editingParcel.surveyNumber,
          owner_name: editOwnerName.trim(),
        })
      : editingParcel.boundaryGeojson;

    setSavingEdit(true);
    try {
      await onUpdateParcel({
        existingParcel: editingParcel,
        updates: {
          surveyNumber: editSurveyNumber.trim() || editingParcel.surveyNumber,
          ownerName: editOwnerName.trim(),
          ownerPhone: editOwnerPhone.trim() || undefined,
          village: editVillage.trim(),
          taluk: editTaluk.trim(),
          district: editDistrict.trim(),
          areaAcres: Number(parsedArea.toFixed(3)),
          landType: editLandType,
          verificationStatus: editStatus,
          latitude: Number(nextLat.toFixed(6)),
          longitude: Number(nextLng.toFixed(6)),
          boundaryGeojson: nextGeoJson,
          boundaryPoints: hasBoundary
            ? editPoints.map((pt, idx) => ({
                index: idx + 1,
                lat: pt.lat,
                lng: pt.lng,
              }))
            : editingParcel.boundaryPoints,
          notes: editNotes.trim() || undefined,
        },
        revisionNote: editRevisionNote.trim() || undefined,
      });
      setEditingParcel(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to update land parcel.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRowVerify = async (id: string) => {
    if (busyRowId) return;
    setBusyRowId(id);
    try {
      await onVerifyParcel(id);
    } finally {
      setBusyRowId(null);
    }
  };

  const handleRowDelete = async (id: string) => {
    if (busyRowId) return;
    setBusyRowId(id);
    try {
      await onDeleteParcel(id);
      setConfirmDeleteId(null);
    } finally {
      setBusyRowId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-7 sm:px-8 sm:py-8">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Cadastral Registry · {isSupabaseConfigured ? 'Live Supabase Database' : 'Local Demo Workspace'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            Land Records
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            Search, filter, register, edit boundaries (preserving revisions), and verify Karnataka agricultural land parcels.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3.5 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setShowRegisterModal(true);
            }}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Register Land
          </button>
        </div>
      </header>

      {/* Search & Filter Toolbar */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#77827B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Land ID, survey no., owner, village..."
            aria-label="Search land records"
            className="h-10 w-full rounded-lg border border-[#E5EAE5] bg-white pr-9 pl-10 text-sm text-[#202923] placeholder:text-[#77827B] focus:border-[#174C38] focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#77827B] hover:text-[#202923]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="relative flex items-center">
          <SlidersHorizontal className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#77827B]" />
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'All' | VerificationStatus)
            }
            aria-label="Filter records by verification status"
            className="h-10 appearance-none rounded-lg border border-[#E5EAE5] bg-white pr-8 pl-9 text-sm font-medium text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
          >
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === 'All' ? 'All Statuses' : st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Meta summary */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#77827B] dark:text-[#9AA8A0]">
        <div className="flex items-center gap-2 tabular-nums">
          <span>
            Showing <strong className="text-[#202923] dark:text-[#ECF2EE]">{filtered.length}</strong> of {parcels.length} parcels
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Total area{' '}
            <strong className="text-[#202923] dark:text-[#ECF2EE]">
              {totalArea.toFixed(2)} ac ({acresToHectares(totalArea)} ha)
            </strong>
          </span>
        </div>
        {(search || statusFilter !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('All');
            }}
            className="font-semibold text-[#174C38] hover:underline dark:text-[#B7D9A8]"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Responsive Table */}
      <div className="mt-3 overflow-hidden rounded-xl border border-[#E5EAE5] bg-white dark:border-[#232F28] dark:bg-[#131B17]">
        {loading && parcels.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-16 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            <Loader2 className="h-4 w-4 animate-spin text-[#174C38]" />
            Loading land parcels from Supabase...
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
              {parcels.length === 0
                ? 'No land parcels registered in database yet'
                : 'No matching land records'}
            </p>
            <p className="mt-1 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              {parcels.length === 0
                ? 'Click "Register Land" to add your first agricultural land parcel.'
                : 'Try a different survey number or clear your filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5EAE5] bg-[#FAFBF9] text-xs font-medium text-[#77827B] dark:border-[#232F28] dark:bg-[#18221D] dark:text-[#8E9C93]">
                  <th className="px-5 py-3.5 font-medium">Land ID</th>
                  <th className="px-4 py-3.5 font-medium">Farmer / Owner</th>
                  <th className="px-4 py-3.5 font-medium">Village / District</th>
                  <th className="px-4 py-3.5 font-medium">Survey Number</th>
                  <th className="px-4 py-3.5 text-right font-medium">Area</th>
                  <th className="px-4 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE5] text-sm dark:divide-[#232F28]">
                {filtered.map((item) => {
                  const isBusy = busyRowId === item.id;
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#F7F9F6] dark:hover:bg-[#18221D]"
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-medium text-[#174C38] dark:text-[#B7D9A8] whitespace-nowrap">
                        {item.id.length > 14 ? `${item.id.slice(0, 8)}...` : item.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-[#202923] dark:text-[#ECF2EE]">
                          {item.ownerName}
                        </div>
                        <div className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                          {item.landType}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-[#202923] dark:text-[#ECF2EE]">
                          {item.village}
                        </div>
                        <div className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                          {item.taluk}, {item.district}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-medium text-[#202923] dark:text-[#ECF2EE] whitespace-nowrap">
                        {item.surveyNumber}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-medium text-[#202923] dark:text-[#ECF2EE] whitespace-nowrap">
                        {item.areaAcres.toFixed(2)} ac
                      </td>
                      <td className="px-4 py-3.5">
                        <LandTechBadge label={item.verificationStatus} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canAdminMutate && item.verificationStatus !== 'Verified' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRowVerify(item.id)}
                              title="Mark as Verified"
                              aria-label={`Verify ${item.surveyNumber}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#77827B] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] disabled:opacity-50 dark:hover:bg-[#1B3528] dark:hover:text-[#B7D9A8]"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4" />
                              )}
                            </button>
                          )}
                          {canAdminMutate && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(item)}
                              title="Edit parcel info & boundary"
                              aria-label={`Edit ${item.surveyNumber}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#77827B] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] disabled:opacity-50 dark:hover:bg-[#1B3528] dark:hover:text-[#B7D9A8]"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onExploreParcel(item.surveyNumber)}
                            title="Inspect on Land Explorer Map"
                            aria-label={`Inspect ${item.surveyNumber} on map`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#77827B] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] dark:hover:bg-[#1B3528] dark:hover:text-[#B7D9A8]"
                          >
                            <MapPin className="h-4 w-4" />
                          </button>
                          {canAdminMutate &&
                            (confirmDeleteId === item.id ? (
                              <div className="inline-flex items-center gap-1 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-2 py-1 dark:border-[#592424] dark:bg-[#381818]">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRowDelete(item.id)}
                                  className="text-[11px] font-semibold text-[#B42318] hover:underline dark:text-[#FCA5A5]"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[11px] text-[#525E57] hover:underline dark:text-[#A4B3AA]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="Remove record"
                                aria-label={`Delete ${item.surveyNumber}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#77827B] transition-colors hover:bg-[#FDECEC] hover:text-[#B42318] disabled:opacity-50 dark:hover:bg-[#381818] dark:hover:text-[#FCA5A5]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register New Land Modal */}
      <AnimatePresence>
        {showRegisterModal && (
          <div
            className="fixed inset-0 z-[1080] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="register-land-modal-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingRegister && setShowRegisterModal(false)}
              className="fixed inset-0 bg-[#0E1411]/45 backdrop-blur-[1px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5EAE5] bg-white shadow-2xl dark:border-[#232F28] dark:bg-[#131B17]"
            >
              <div className="flex items-center justify-between border-b border-[#E5EAE5] px-6 py-4 dark:border-[#232F28]">
                <div>
                  <h2
                    id="register-land-modal-title"
                    className="font-display text-lg font-bold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Register Agricultural Land Parcel
                  </h2>
                  <p className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                    Save a surveyed parcel with GeoJSON boundary vertices directly to{' '}
                    {isSupabaseConfigured ? 'Supabase `land_parcels`' : 'Karnataka Workspace'}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  aria-label="Close registration modal"
                  className="rounded-lg p-1.5 text-[#77827B] hover:bg-[#F7F9F6] dark:hover:bg-[#1B2520]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => void handleCreateParcel(e)}
                className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRegMode('existing')}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      regMode === 'existing'
                        ? 'border-[#174C38] bg-[#F4F9F5] dark:border-[#8BAF96] dark:bg-[#1A2E23]'
                        : 'border-[#E5EAE5] dark:border-[#26342C]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Existing Land
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Parcel with existing government survey number
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegMode('new_without_survey')}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      regMode === 'new_without_survey'
                        ? 'border-[#174C38] bg-[#F4F9F5] dark:border-[#8BAF96] dark:bg-[#1A2E23]'
                        : 'border-[#E5EAE5] dark:border-[#26342C]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      New Land Without Survey Number
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Provisional registration pending survey number
                    </p>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Owner / Farmer Name *
                    </label>
                    <input
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. Siddaramaiah K."
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Phone Number
                    </label>
                    <input
                      value={ownerPhone}
                      onChange={(e) =>
                        setOwnerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="10-digit mobile"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Survey Number {regMode === 'existing' ? '*' : '(Optional)'}
                    </label>
                    <input
                      value={surveyNumber}
                      disabled={regMode === 'new_without_survey'}
                      onChange={(e) => setSurveyNumber(e.target.value)}
                      placeholder={
                        regMode === 'existing'
                          ? 'e.g. 214/3A'
                          : 'Pending Assignment'
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 font-mono text-sm text-[#202923] focus:border-[#174C38] focus:outline-none disabled:opacity-60 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                        Area (Acres) *
                      </label>
                      {computedArea > 0 && (
                        <button
                          type="button"
                          onClick={() => setAreaAcres(computedArea.toFixed(2))}
                          className="text-[11px] font-medium text-[#174C38] hover:underline dark:text-[#B7D9A8]"
                        >
                          Use {computedArea.toFixed(2)} ac
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      value={areaAcres}
                      onChange={(e) => setAreaAcres(e.target.value)}
                      placeholder="e.g. 3.25"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Village *
                    </label>
                    <input
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder="e.g. Devanahalli"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Taluk *
                    </label>
                    <input
                      value={taluk}
                      onChange={(e) => setTaluk(e.target.value)}
                      placeholder="e.g. Tumakuru"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      District *
                    </label>
                    <input
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g. Bengaluru Rural"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Land Type
                    </label>
                    <select
                      value={landType}
                      onChange={(e) => setLandType(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    >
                      <option>Agricultural · Irrigated</option>
                      <option>Agricultural · Dryland</option>
                      <option>Agricultural · Wetland Paddy</option>
                      <option>Agricultural · Orchard</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Boundary Coordinates ({points.length} vertices)
                    </span>
                    <button
                      type="button"
                      onClick={() => setPoints([])}
                      className="text-xs font-medium text-[#77827B] hover:text-[#B42318]"
                    >
                      Clear points
                    </button>
                  </div>
                  <BoundaryMiniMap
                    points={points}
                    onAddPoint={(pt) => setPoints((prev) => [...prev, pt])}
                  />
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]"
                  >
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5 border-t border-[#E5EAE5] pt-4 dark:border-[#232F28]">
                  <button
                    type="button"
                    disabled={savingRegister}
                    onClick={() => setShowRegisterModal(false)}
                    className="h-9 rounded-lg border border-[#E5EAE5] px-4 text-xs font-semibold text-[#202923] dark:border-[#26342C] dark:text-[#ECF2EE]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingRegister}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
                  >
                    {savingRegister ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {savingRegister ? 'Saving...' : 'Save Land Parcel'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Land Parcel & Boundary Revision Modal */}
      <AnimatePresence>
        {editingParcel && (
          <div
            className="fixed inset-0 z-[1080] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-land-modal-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingEdit && setEditingParcel(null)}
              className="fixed inset-0 bg-[#0E1411]/45 backdrop-blur-[1px]"
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5EAE5] bg-white shadow-2xl dark:border-[#232F28] dark:bg-[#131B17]"
            >
              <div className="flex items-center justify-between border-b border-[#E5EAE5] px-6 py-4 dark:border-[#232F28]">
                <div>
                  <h2
                    id="edit-land-modal-title"
                    className="font-display text-lg font-bold text-[#202923] dark:text-[#ECF2EE]"
                  >
                    Edit Land Parcel — Survey No. {editingParcel.surveyNumber}
                  </h2>
                  <p className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                    Updating boundary coordinates automatically archives the previous boundary in revision history.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingParcel(null)}
                  aria-label="Close edit modal"
                  className="rounded-lg p-1.5 text-[#77827B] hover:bg-[#F7F9F6] dark:hover:bg-[#1B2520]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => void handleSaveEdit(e)}
                className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Owner Name *
                    </label>
                    <input
                      value={editOwnerName}
                      onChange={(e) => setEditOwnerName(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Owner Phone
                    </label>
                    <input
                      value={editOwnerPhone}
                      onChange={(e) =>
                        setEditOwnerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 font-mono text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Survey Number *
                    </label>
                    <input
                      value={editSurveyNumber}
                      onChange={(e) => setEditSurveyNumber(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 font-mono text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                        Area (Acres) *
                      </label>
                      {editComputedArea > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditAreaAcres(editComputedArea.toFixed(2))
                          }
                          className="text-[11px] font-medium text-[#174C38] hover:underline dark:text-[#B7D9A8]"
                        >
                          Use {editComputedArea.toFixed(2)} ac
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      value={editAreaAcres}
                      onChange={(e) => setEditAreaAcres(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm tabular-nums text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Village *
                    </label>
                    <input
                      value={editVillage}
                      onChange={(e) => setEditVillage(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Taluk *
                    </label>
                    <input
                      value={editTaluk}
                      onChange={(e) => setEditTaluk(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      District *
                    </label>
                    <input
                      value={editDistrict}
                      onChange={(e) => setEditDistrict(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Verification Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as VerificationStatus)
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    >
                      <option value="Verified">Verified</option>
                      <option value="Pending Verification">
                        Pending Verification
                      </option>
                      <option value="Survey Completed">Survey Completed</option>
                      <option value="Newly Registered">Newly Registered</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Land Type
                    </label>
                    <select
                      value={editLandType}
                      onChange={(e) => setEditLandType(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    >
                      <option>Agricultural · Irrigated</option>
                      <option>Agricultural · Dryland</option>
                      <option>Agricultural · Wetland Paddy</option>
                      <option>Agricultural · Orchard</option>
                      <option>Agricultural · Plantation</option>
                      <option>Agricultural · Cropland</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Boundary Revision Note
                    </label>
                    <input
                      value={editRevisionNote}
                      onChange={(e) => setEditRevisionNote(e.target.value)}
                      placeholder="Reason for boundary update (optional)"
                      className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    Notes
                  </label>
                  <input
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Survey notes or field remarks"
                    className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Parcel Boundary Coordinates ({editPoints.length} vertices)
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditPoints([])}
                      className="text-xs font-medium text-[#77827B] hover:text-[#B42318]"
                    >
                      Redraw boundary
                    </button>
                  </div>
                  <BoundaryMiniMap
                    points={editPoints}
                    onAddPoint={(pt) => setEditPoints((prev) => [...prev, pt])}
                  />
                </div>

                {editRevisions.length > 0 && (
                  <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-3.5 dark:border-[#232F28] dark:bg-[#18221D]">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                      <History className="h-3.5 w-3.5" />
                      Preserved Previous Boundary Versions ({editRevisions.length})
                    </div>
                    <ul className="mt-2 space-y-1.5 text-[11px] text-[#525E57] dark:text-[#9AA8A0]">
                      {editRevisions.slice(0, 4).map((rev) => (
                        <li
                          key={rev.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            Rev #{rev.revision_number} ·{' '}
                            {rev.previous_area_acres
                              ? `${Number(rev.previous_area_acres).toFixed(2)} ac`
                              : 'Archived'}{' '}
                            — {rev.revision_note || 'Previous boundary'}
                          </span>
                          <span className="font-mono text-[10px]">
                            {new Date(rev.created_at).toLocaleDateString('en-IN')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {editError && (
                  <p
                    role="alert"
                    className="rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]"
                  >
                    {editError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5 border-t border-[#E5EAE5] pt-4 dark:border-[#232F28]">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setEditingParcel(null)}
                    className="h-9 rounded-lg border border-[#E5EAE5] px-4 text-xs font-semibold text-[#202923] dark:border-[#26342C] dark:text-[#ECF2EE]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
                  >
                    {savingEdit ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {savingEdit ? 'Saving Changes...' : 'Save Parcel Updates'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
