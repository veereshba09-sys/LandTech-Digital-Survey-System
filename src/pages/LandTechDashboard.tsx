import { useMemo } from 'react';
import {
  ArrowUpRight,
  Clock3,
  FileCheck2,
  FileText,
  MapPinned,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import { acresToHectares } from '../data/landRecords';
import type {
  LandParcelRecord,
  PageName,
  SurveyApplicationRecord,
  WorkspaceActivity,
} from '../types';
import { LandTechBadge } from '../components/LandTechBadge';
import { InteractiveParcelMap } from '../components/map/InteractiveParcelMap';

interface LandTechDashboardProps {
  userName: string;
  parcels: LandParcelRecord[];
  applications: SurveyApplicationRecord[];
  activities: WorkspaceActivity[];
  onNavigate: (page: PageName) => void;
  onExploreParcel: (surveyNumber: string) => void;
}

export function LandTechDashboard({
  userName,
  parcels,
  applications,
  activities,
  onNavigate,
  onExploreParcel,
}: LandTechDashboardProps) {
  const metrics = useMemo(() => {
    const totalAcres = parcels.reduce((sum, p) => sum + p.areaAcres, 0);
    const totalHectares = acresToHectares(totalAcres);
    const pendingVerification = parcels.filter(
      (p) => p.verificationStatus === 'Pending Verification'
    ).length;
    const awaitingReviewApps = applications.filter(
      (a) => a.status === 'submitted' || a.status === 'under_review'
    ).length;

    return [
      {
        label: 'Registered parcels',
        value: String(parcels.length),
        detail: `${parcels.filter((p) => p.verificationStatus === 'Verified').length} verified in Karnataka`,
        icon: MapPinned,
      },
      {
        label: 'Survey applications',
        value: String(applications.length),
        detail: `${awaitingReviewApps} awaiting review`,
        icon: FileCheck2,
      },
      {
        label: 'Pending verification',
        value: String(pendingVerification),
        detail: 'Boundary records under review',
        icon: ShieldCheck,
      },
      {
        label: 'Areas monitored',
        value: `${totalHectares.toFixed(1)} ha`,
        detail: `${totalAcres.toFixed(2)} acres mapped`,
        icon: Sprout,
      },
    ];
  }, [parcels, applications]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-7 sm:px-8 sm:py-8">
      {/* Greeting & Primary Actions */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#77827B] dark:text-[#8E9C93]">
            Land Intelligence Overview · Karnataka Workspace
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            Welcome back, {userName}
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            Monitor registered agricultural parcels, survey applications, and Sentinel-2 satellite observations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('Reports')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-4 text-sm font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE] dark:hover:bg-[#1F2C25] whitespace-nowrap"
          >
            <FileText className="h-4 w-4 text-[#77827B] dark:text-[#9AA8A0]" />
            View reports
          </button>
          <button
            type="button"
            onClick={() => onNavigate('Land Explorer')}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
          >
            <MapPinned className="h-4 w-4" />
            Explore land
          </button>
        </div>
      </header>

      {/* Four Stat Cards */}
      <section
        aria-label="Workspace statistics"
        className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {metrics.map((stat) => {
          const Icon = stat.icon;
          return (
            <article
              key={stat.label}
              className="rounded-xl border border-[#E5EAE5] bg-white p-5 transition-colors hover:border-[#C8D5CB] dark:border-[#232F28] dark:bg-[#131B17] dark:hover:border-[#34473C]"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
                  {stat.label}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F4F7F4] text-[#174C38] dark:bg-[#1A2D23] dark:text-[#B7D9A8]">
                  <Icon className="h-4 w-4" strokeWidth={1.8} />
                </div>
              </div>
              <div className="mt-3 font-display tabular-nums text-[28px] font-bold leading-none tracking-tight text-[#202923] dark:text-[#ECF2EE]">
                {stat.value}
              </div>
              <p className="mt-2 text-xs text-[#77827B] dark:text-[#8E9C93]">
                {stat.detail}
              </p>
            </article>
          );
        })}
      </section>

      {/* Main Split: Live Interactive Land Overview Map + Satellite Intelligence */}
      <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <article className="flex flex-col rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17] lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Land overview
              </h2>
              <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                Interactive view of monitored Bengaluru Rural and Tumakuru parcels — click any marker to inspect
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('Land Explorer')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3 py-1.5 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8] whitespace-nowrap"
            >
              Open explorer
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <InteractiveParcelMap
            parcels={parcels}
            compact
            heightClass="h-[320px]"
            onSelectParcel={(selected) => onExploreParcel(selected.surveyNumber)}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#77827B] dark:text-[#8E9C93]">
            <span>Bengaluru Rural · Tumakuru District · Karnataka</span>
            <span className="tabular-nums">
              {parcels.length} mapped GeoJSON boundaries
            </span>
          </div>
        </article>

        {/* Satellite Intelligence Card */}
        <article className="flex flex-col justify-between rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17] lg:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Satellite intelligence
                </h2>
                <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                  Google Earth Engine · Sentinel-2
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
                <Clock3 className="h-4 w-4" />
              </div>
            </div>

            <div className="mt-5 space-y-3 rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D]">
              <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                Time Series Explorer
              </p>
              <p className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Historical imagery comparison
              </p>
              <p className="text-xs leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
                Compare past and recent Sentinel-2 satellite observations side-by-side over any registered parcel boundary to monitor crop cycles and bund changes.
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono text-[#525E57] dark:text-[#9AA8A0]">
                <span>COPERNICUS/S2_SR</span>
                <span aria-hidden="true">·</span>
                <span>B4 / B3 / B2</span>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('Historical Imagery')}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D]"
            >
              Open Historical Imagery
              <ArrowUpRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('Land Records')}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              Manage Land Records
            </button>
          </div>
        </article>
      </section>

      {/* Recent Activity Table */}
      <section className="mt-6 overflow-hidden rounded-xl border border-[#E5EAE5] bg-white dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex items-center justify-between gap-4 border-b border-[#E5EAE5] px-5 py-4 dark:border-[#232F28]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
              Recent activity
            </h2>
            <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              Latest updates across your Karnataka workspace
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('Survey Applications')}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:text-[#B7D9A8] dark:hover:bg-[#1B3528] whitespace-nowrap"
          >
            View applications
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5EAE5] bg-[#FAFBF9] text-xs font-medium text-[#77827B] dark:border-[#232F28] dark:bg-[#18221D] dark:text-[#8E9C93]">
                <th className="px-5 py-3 font-medium">Activity</th>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-5 py-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE5] text-sm dark:divide-[#232F28]">
              {activities.slice(0, 6).map((item) => (
                <tr
                  key={item.id}
                  onClick={() => {
                    if (item.surveyNumber) {
                      onExploreParcel(item.surveyNumber);
                    }
                  }}
                  className={`transition-colors hover:bg-[#F7F9F6] dark:hover:bg-[#18221D] ${
                    item.surveyNumber ? 'cursor-pointer' : ''
                  }`}
                >
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                      {item.location}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 tabular-nums text-xs text-[#77827B] dark:text-[#9AA8A0] whitespace-nowrap">
                    {item.time}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <LandTechBadge label={item.status} tone={item.tone} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
