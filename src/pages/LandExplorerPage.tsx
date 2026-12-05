import { FormEvent, useEffect, useState } from 'react';
import {
  FilePlus2,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { acresToHectares } from '../data/landRecords';
import type {
  ApplicationStatus,
  LandParcelRecord,
  SurveyApplicationInput,
  SurveyApplicationRecord,
  UserProfile,
} from '../types';
import { LandTechBadge } from '../components/LandTechBadge';
import { HistoricalComparisonPanel } from '../components/map/HistoricalComparisonPanel';
import { InteractiveParcelMap } from '../components/map/InteractiveParcelMap';
import { AdminApplicationReviewPanel } from '../components/survey/AdminApplicationReviewPanel';
import { SurveyApplicationFormPanel } from '../components/survey/SurveyApplicationFormPanel';

interface LandExplorerPageProps {
  parcels: LandParcelRecord[];
  currentUser: UserProfile;
  searchText: string;
  onSearchTextChange: (value: string) => void;
  searchedLand: LandParcelRecord | null;
  searchLoading: boolean;
  searchMessage: string;
  onRunSearch: (query?: string) => void;
  onSubmitSurveyApplication: (
    input: SurveyApplicationInput
  ) => Promise<SurveyApplicationRecord>;
  onNavigateToApplications: () => void;
  /** Admin "Open in Explorer" selected application context */
  selectedApplication: SurveyApplicationRecord | null;
  selectedApplicationLoading: boolean;
  onCloseSelectedApplication: () => void;
  onSaveBoundaryRevision: (params: {
    application: SurveyApplicationRecord;
    points: Array<{ index: number; lat: number; lng: number }>;
    geojson: GeoJSON.GeoJsonObject;
    areaAcres: number;
    areaGuntas: number;
    revisionNote: string;
  }) => Promise<void>;
  onReviewApplicationDecision: (params: {
    application: SurveyApplicationRecord;
    nextStatus: ApplicationStatus;
    rejectionReason?: string;
    note?: string;
  }) => Promise<void>;
}

export function LandExplorerPage({
  parcels,
  currentUser,
  searchText,
  onSearchTextChange,
  searchedLand,
  searchLoading,
  searchMessage,
  onRunSearch,
  onSubmitSurveyApplication,
  onNavigateToApplications,
  selectedApplication,
  selectedApplicationLoading,
  onCloseSelectedApplication,
  onSaveBoundaryRevision,
  onReviewApplicationDecision,
}: LandExplorerPageProps) {
  const [showApplicationForm, setShowApplicationForm] = useState(false);

  // Close application form when a different parcel is found or when entering Admin Application Review
  useEffect(() => {
    setShowApplicationForm(false);
  }, [searchedLand?.id, selectedApplication?.id]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (selectedApplication) {
      onCloseSelectedApplication();
    }
    onRunSearch(searchText);
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      {/* Header + Search Box */}
      <header className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
              {selectedApplication
                ? 'Admin Verification · Submitted Application Boundary Review'
                : 'Cadastral Search & Satellite Boundary Viewer'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE]">
              Land Explorer
            </h1>
            <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
              {selectedApplication
                ? 'Inspecting the exact geographical boundary and coordinates submitted by the applicant.'
                : 'Search any survey number or village to inspect parcel boundaries, overlay Sentinel-2 imagery, or apply for a survey.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (selectedApplication) onCloseSelectedApplication();
              setShowApplicationForm((v) => !v);
            }}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] whitespace-nowrap"
          >
            <FilePlus2 className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
            {showApplicationForm ? 'Hide Survey Form' : 'Apply for Land Survey'}
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#77827B]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => onSearchTextChange(e.target.value)}
              placeholder="Enter survey number (e.g. 123/1, 124/3, 86/1) or village..."
              aria-label="Search survey number"
              className="h-11 w-full rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] pr-10 pl-10 text-sm text-[#202923] placeholder:text-[#77827B] focus:border-[#174C38] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#174C38]/15 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] dark:focus:border-[#8BAF96] dark:focus:bg-[#131B17]"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => onSearchTextChange('')}
                aria-label="Clear search query"
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-[#77827B] hover:text-[#202923]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={searchLoading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#174C38] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] disabled:opacity-65 whitespace-nowrap"
          >
            {searchLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                Search Land
              </>
            )}
          </button>
        </form>

        {/* Quick survey selectors */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#77827B] dark:text-[#8E9C93]">
            Quick lookup:
          </span>
          {parcels.slice(0, 6).map((p) => {
            const active = !selectedApplication && searchedLand?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  if (selectedApplication) onCloseSelectedApplication();
                  onSearchTextChange(p.surveyNumber);
                  onRunSearch(p.surveyNumber);
                }}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#174C38] bg-[#EAF3EC] font-semibold text-[#174C38] dark:border-[#8BAF96] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                    : 'border-[#E5EAE5] bg-[#FAFBF9] text-[#525E57] hover:border-[#8BAF96] hover:text-[#202923] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#A4B3AA]'
                }`}
              >
                {p.surveyNumber} · {p.village}
              </button>
            );
          })}
        </div>
      </header>

      {/* ADMIN "OPEN IN EXPLORER" APPLICATION REVIEW MODE */}
      {selectedApplicationLoading ? (
        <section className="flex items-center justify-center gap-3 rounded-xl border border-[#E5EAE5] bg-white py-20 text-sm text-[#77827B] dark:border-[#232F28] dark:bg-[#131B17] dark:text-[#9AA8A0]">
          <Loader2 className="h-5 w-5 animate-spin text-[#174C38] dark:text-[#B7D9A8]" />
          Loading submitted application and boundary coordinates...
        </section>
      ) : selectedApplication ? (
        <AdminApplicationReviewPanel
          application={selectedApplication}
          registeredParcels={parcels}
          currentUser={currentUser}
          onBackToApplications={onNavigateToApplications}
          onCloseReview={onCloseSelectedApplication}
          onSaveBoundaryRevision={onSaveBoundaryRevision}
          onDecision={onReviewApplicationDecision}
        />
      ) : (
        <>
          {/* Not found notice + Survey Application trigger */}
          {searchMessage && !searchedLand && !searchLoading && (
            <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#F2E0B6] bg-[#FDF6E4]/65 p-5 sm:flex-row sm:items-center dark:border-[#4D3B1A] dark:bg-[#2B2212]">
              <div>
                <p className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Survey No. "{searchText.trim()}" is not registered
                </p>
                <p className="mt-0.5 text-xs text-[#525E57] dark:text-[#D5C39A]">
                  {searchMessage}
                </p>
              </div>
              {!showApplicationForm && (
                <button
                  type="button"
                  onClick={() => setShowApplicationForm(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Apply for Land Survey
                </button>
              )}
            </section>
          )}

          {/* Map-First Survey Application Workflow */}
          {showApplicationForm && (
            <SurveyApplicationFormPanel
              initialSurveyNumber={searchedLand?.surveyNumber ?? searchText.trim()}
              initialVillage={searchedLand?.village ?? ''}
              initialTaluk={searchedLand?.taluk ?? ''}
              initialDistrict={searchedLand?.district ?? ''}
              initialApplicantEmail={
                currentUser.authenticated ? currentUser.email : ''
              }
              initialCenter={
                searchedLand
                  ? [searchedLand.latitude, searchedLand.longitude]
                  : undefined
              }
              referenceBoundaryGeojson={searchedLand?.boundaryGeojson ?? null}
              parcelId={searchedLand?.id ?? null}
              onSubmitApplication={onSubmitSurveyApplication}
              onCancel={() => setShowApplicationForm(false)}
              onViewApplications={onNavigateToApplications}
            />
          )}

          {/* Found Land Details + Interactive Satellite Map + Historical Comparison */}
          {searchedLand ? (
            <>
              <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE5] pb-5 dark:border-[#232F28]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                        {searchedLand.id}
                      </span>
                      <span aria-hidden="true" className="text-[#CBD3CD] dark:text-[#33443B]">
                        ·
                      </span>
                      <LandTechBadge label={searchedLand.verificationStatus} />
                    </div>
                    <h2 className="mt-1.5 font-display text-xl font-bold text-[#202923] dark:text-[#ECF2EE]">
                      Survey No. {searchedLand.surveyNumber} — {searchedLand.ownerName}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                      {searchedLand.village}, {searchedLand.taluk} Taluk, {searchedLand.district} District, {searchedLand.state}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowApplicationForm(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8] whitespace-nowrap"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Request Resurvey / Correction
                  </button>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Survey number</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.surveyNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Owner name</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.ownerName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Village</dt>
                    <dd className="mt-0.5 text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.village}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Taluk</dt>
                    <dd className="mt-0.5 text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.taluk}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">District</dt>
                    <dd className="mt-0.5 text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.district}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Land area</dt>
                    <dd className="mt-0.5 tabular-nums text-sm font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                      {searchedLand.areaAcres.toFixed(2)} acres{' '}
                      <span className="font-normal text-[#77827B] dark:text-[#9AA8A0]">
                        ({acresToHectares(searchedLand.areaAcres)} ha)
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Boundary data</dt>
                    <dd className="mt-0.5 text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.boundaryGeojson ? 'GeoJSON Available' : 'Not specified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">Survey date</dt>
                    <dd className="mt-0.5 tabular-nums text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {searchedLand.surveyDate || 'Not provided'}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      Land location map
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                      {searchedLand.latitude.toFixed(4)}° N, {searchedLand.longitude.toFixed(4)}° E
                    </span>
                  </div>

                  <InteractiveParcelMap parcel={searchedLand} heightClass="h-[480px]" />
                </div>
              </section>

              <HistoricalComparisonPanel
                surveyNumber={searchedLand.surveyNumber}
                boundaryGeojson={searchedLand.boundaryGeojson}
              />
            </>
          ) : !showApplicationForm ? (
            <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                  <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    All Registered Karnataka Parcels
                  </h2>
                </div>
                <span className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                  Click any marker or search a survey number above
                </span>
              </div>

              <InteractiveParcelMap
                parcels={parcels}
                heightClass="h-[520px]"
                onSelectParcel={(selected) => {
                  onSearchTextChange(selected.surveyNumber);
                  onRunSearch(selected.surveyNumber);
                }}
              />
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
