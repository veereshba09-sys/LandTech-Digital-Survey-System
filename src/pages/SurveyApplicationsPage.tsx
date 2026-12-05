import { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock3,
  Compass,
  FileCheck2,
  MapPin,
  MapPinned,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  ApplicationNotification,
  ApplicationStatus,
  SurveyApplicationRecord,
} from '../types';
import { formatAcresAndGuntas } from '../utils/geospatial';
import { LandTechBadge } from '../components/LandTechBadge';

interface SurveyApplicationsPageProps {
  applications: SurveyApplicationRecord[];
  notifications: ApplicationNotification[];
  loading: boolean;
  onRefresh: () => void;
  onNewApplication: () => void;
  onOpenApplicationInExplorer: (applicationId: string) => void;
  onMarkNotificationRead: (notificationId: string) => void;
}

const FILTER_TABS: Array<{ id: 'all' | ApplicationStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'survey_scheduled', label: 'Survey Scheduled' },
  { id: 'survey_in_progress', label: 'Survey In Progress' },
  { id: 'completed', label: 'Completed' },
];

export function SurveyApplicationsPage({
  applications,
  notifications,
  loading,
  onRefresh,
  onNewApplication,
  onOpenApplicationInExplorer,
  onMarkNotificationRead,
}: SurveyApplicationsPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>(
    'all'
  );
  const [showNotifications, setShowNotifications] = useState(false);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const summary = useMemo(() => {
    const awaiting = applications.filter(
      (item) =>
        item.status === 'pending' ||
        item.status === 'submitted' ||
        item.status === 'under_review'
    ).length;
    const approved = applications.filter(
      (item) =>
        item.status === 'approved' ||
        item.status === 'survey_scheduled' ||
        item.status === 'survey_in_progress' ||
        item.status === 'completed'
    ).length;
    const rejected = applications.filter((item) => item.status === 'rejected').length;
    return {
      total: applications.length,
      awaiting,
      approved,
      rejected,
    };
  }, [applications]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return applications;
    if (statusFilter === 'pending') {
      return applications.filter(
        (a) => a.status === 'pending' || a.status === 'submitted'
      );
    }
    if (statusFilter === 'survey_scheduled') {
      return applications.filter(
        (a) => a.status === 'survey_scheduled' || a.status === 'scheduled'
      );
    }
    return applications.filter((a) => a.status === statusFilter);
  }, [applications, statusFilter]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-7 sm:px-8 sm:py-8">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Admin Portal · Application Verification
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            Survey Applications
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            Inspect applicant-marked satellite boundaries in Land Explorer, verify parcel overlaps, and record approvals or rejections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={() => setShowNotifications((v) => !v)}
              className="relative inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-3.5 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
            >
              <Bell className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
              Notifications
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#174C38] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onNewApplication}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
          >
            <MapPinned className="h-4 w-4" />
            New application
          </button>
        </div>
      </header>

      {/* Applicant Notifications Drawer (shows approval/rejection notices sent to applicants) */}
      {showNotifications && notifications.length > 0 && (
        <section className="mt-5 rounded-xl border border-[#CFE3D5] bg-white p-4 dark:border-[#244D3A] dark:bg-[#131B17]">
          <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-2.5 dark:border-[#232F28]">
            <h2 className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
              Recent Applicant Notifications ({notifications.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowNotifications(false)}
              className="text-xs text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0]"
            >
              Hide
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {notifications.slice(0, 6).map((n) => (
              <li
                key={n.id}
                className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  n.decision === 'rejected'
                    ? 'border-[#F7C9C6] bg-[#FDECEC]/60 dark:border-[#592424] dark:bg-[#381818]/60'
                    : 'border-[#E5EAE5] bg-[#FAFBF9] dark:border-[#232F28] dark:bg-[#18221D]'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    {n.title}
                  </p>
                  <p className="text-[#525E57] dark:text-[#A4B3AA]">{n.message}</p>
                  {n.rejection_reason && (
                    <p className="font-medium text-[#B42318] dark:text-[#FCA5A5]">
                      Rejection Reason: {n.rejection_reason}
                    </p>
                  )}
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkNotificationRead(n.id)}
                    className="rounded border border-[#E5EAE5] bg-white px-2 py-0.5 text-[11px] font-medium text-[#174C38] hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#B7D9A8]"
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Summary Cards */}
      <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <article className="flex items-center gap-3.5 rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EDF3FA] text-[#1E4E79] dark:bg-[#14273B] dark:text-[#93C5FD]">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
              Total applications
            </p>
            <p className="mt-0.5 font-display tabular-nums text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
              {summary.total}
            </p>
          </div>
        </article>

        <article className="flex items-center gap-3.5 rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FDF6E4] text-[#8A5A00] dark:bg-[#332712] dark:text-[#F4CB73]">
            <Clock3 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
              Pending / Under review
            </p>
            <p className="mt-0.5 font-display tabular-nums text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
              {summary.awaiting}
            </p>
          </div>
        </article>

        <article className="flex items-center gap-3.5 rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
              Approved / Active
            </p>
            <p className="mt-0.5 font-display tabular-nums text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
              {summary.approved}
            </p>
          </div>
        </article>

        <article className="flex items-center gap-3.5 rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FDECEC] text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]">
            <XCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
              Rejected
            </p>
            <p className="mt-0.5 font-display tabular-nums text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
              {summary.rejected}
            </p>
          </div>
        </article>
      </section>

      {/* Filter & List Heading */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
            Submitted Applications
          </h2>
          <p className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Click <strong>Open in Explorer</strong> on any application to jump directly to the applicant's marked satellite boundary ({filtered.length} records)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E5EAE5] bg-white p-1 dark:border-[#232F28] dark:bg-[#131B17]">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]'
                  : 'text-[#77827B] hover:text-[#202923] dark:text-[#9AA8A0] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Application Cards */}
      {filtered.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#E5EAE5] bg-white px-6 py-14 text-center dark:border-[#232F28] dark:bg-[#131B17]">
          <FileCheck2 className="mx-auto h-7 w-7 text-[#8BAF96]" />
          <h3 className="mt-3 font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
            No applications match this filter
          </h3>
          <p className="mt-1 text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Submit a new land survey request from Land Explorer or select another status filter.
          </p>
          <button
            type="button"
            onClick={onNewApplication}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D]"
          >
            <MapPinned className="h-3.5 w-3.5" />
            Create Application
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {filtered.map((item) => {
            const parsedDate = item.application_date || item.created_at
              ? new Date(item.application_date || item.created_at)
              : null;
            const submittedDate =
              parsedDate && !Number.isNaN(parsedDate.getTime())
                ? parsedDate.toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Date unavailable';

            const pointCount = item.boundary_points?.length ?? 0;
            const hasBoundary = pointCount >= 3 || Boolean(item.boundary_geojson);
            const revisionCount = item.boundary_revisions?.length ?? 0;
            const areaAcres =
              typeof item.calculated_area_acres === 'number' &&
              item.calculated_area_acres > 0
                ? item.calculated_area_acres
                : null;

            return (
              <article
                key={item.id}
                className="rounded-xl border border-[#E5EAE5] bg-white p-5 transition-colors hover:border-[#C8D5CB] dark:border-[#232F28] dark:bg-[#131B17] dark:hover:border-[#34473C]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
                      <FileCheck2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#77827B] dark:text-[#8E9C93]">
                        Application ID
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-mono text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                          {item.application_number || item.id}
                        </h3>
                        <span className="font-mono text-[11px] text-[#77827B] dark:text-[#8E9C93]">
                          ({item.id})
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                        <Clock3 className="h-3.5 w-3.5" />
                        Applied {submittedDate}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <LandTechBadge label={item.status} />
                    <button
                      type="button"
                      onClick={() => onOpenApplicationInExplorer(item.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#174C38] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Open in Explorer
                    </button>
                  </div>
                </div>

                <div className="my-4 border-t border-[#E5EAE5] dark:border-[#232F28]" />

                <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Applicant Name
                    </dt>
                    <dd className="mt-0.5 text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      {item.applicant_name || 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Survey Number
                    </dt>
                    <dd className="mt-0.5 font-mono text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                      {item.survey_number || 'Pending Assignment'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Village, Taluk & District
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {[item.village, item.taluk, item.district]
                        .filter(Boolean)
                        .join(', ') || 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Submitted Land Area
                    </dt>
                    <dd className="mt-0.5 text-xs font-semibold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
                      {areaAcres
                        ? `${areaAcres.toFixed(3)} ac (${formatAcresAndGuntas(areaAcres)})`
                        : 'Not calculated'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Boundary Status
                    </dt>
                    <dd className="mt-0.5">
                      {hasBoundary ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                          <MapPin className="h-3.5 w-3.5" />
                          Submitted ({pointCount || 'GeoJSON'} pts)
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-[#8A5A00] dark:text-[#F4CB73]">
                          Not marked
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#77827B] dark:text-[#9AA8A0]">
                      Survey Reason
                    </dt>
                    <dd className="mt-0.5 text-xs font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {item.reason || 'Land Survey'}
                    </dd>
                  </div>
                </dl>

                {/* Visible Rejection Reason for Applicant & Admin Transparency */}
                {item.status === 'rejected' && item.rejection_reason && (
                  <div className="mt-4 rounded-lg border border-[#F7C9C6] bg-[#FDECEC]/65 px-3.5 py-2.5 text-xs text-[#8A1B12] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]">
                    <strong>Rejection Reason:</strong> {item.rejection_reason}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAE5] pt-3.5 dark:border-[#232F28]">
                  <span className="inline-flex flex-wrap items-center gap-2 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                    <ShieldCheck className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                    <span>
                      {item.reviewed_by_name
                        ? `Reviewed by ${item.reviewed_by_name}`
                        : 'Awaiting administrator boundary verification'}
                    </span>
                    {revisionCount > 0 && (
                      <span className="rounded bg-[#EDF3FA] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E4E79] dark:bg-[#14273B] dark:text-[#93C5FD]">
                        {revisionCount} Admin{' '}
                        {revisionCount === 1 ? 'Revision' : 'Revisions'}
                      </span>
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => onOpenApplicationInExplorer(item.id)}
                    className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3 py-1.5 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#B7D9A8]"
                  >
                    Inspect Boundary & Review →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
