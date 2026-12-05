import { FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  FileCheck2,
  FilePlus2,
  History,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { acresToHectares } from '../data/landRecords';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import type {
  ApplicationNotification,
  LandParcelRecord,
  SurveyApplicationRecord,
  UserProfile,
} from '../types';
import { LandTechBadge } from '../components/LandTechBadge';

interface UserPortalPageProps {
  user: UserProfile;
  parcels: LandParcelRecord[];
  applications: SurveyApplicationRecord[];
  notifications: ApplicationNotification[];
  loading: boolean;
  onRefresh: () => void;
  onExploreParcel: (surveyNumber: string) => void;
  onOpenApplicationInExplorer: (applicationId: string) => void;
  onNewApplication: () => void;
  onGoToSettings: () => void;
  onMarkNotificationRead: (id: string) => void;
  onUpdateProfile: (updates: {
    name: string;
    phone?: string;
    village?: string;
    taluk?: string;
    district?: string;
  }) => Promise<void>;
}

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

export function UserPortalPage({
  user,
  parcels,
  applications,
  notifications,
  loading,
  onRefresh,
  onExploreParcel,
  onOpenApplicationInExplorer,
  onNewApplication,
  onGoToSettings,
  onMarkNotificationRead,
  onUpdateProfile,
}: UserPortalPageProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [village, setVillage] = useState(user.village || '');
  const [taluk, setTaluk] = useState(user.taluk || '');
  const [district, setDistrict] = useState(user.district || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  // Filter parcels & applications belonging to the current user
  const myParcels = useMemo(() => {
    if (!isSupabaseConfigured) {
      return parcels;
    }
    if (!user.authenticated || !user.id) return [];
    return parcels.filter(
      (p) =>
        p.ownerUserId === user.id ||
        (user.name &&
          p.ownerName.toLowerCase() === user.name.toLowerCase())
    );
  }, [parcels, user.authenticated, user.id, user.name]);

  const myApplications = useMemo(() => {
    if (!isSupabaseConfigured) {
      return applications;
    }
    if (!user.authenticated || !user.id) return [];
    return applications.filter(
      (app) =>
        app.applicant_id === user.id ||
        (user.email &&
          app.applicant_email?.toLowerCase() === user.email.toLowerCase())
    );
  }, [applications, user.authenticated, user.email, user.id]);

  const myNotifications = useMemo(() => {
    if (!isSupabaseConfigured) return notifications;
    if (!user.authenticated || !user.id) return [];
    return notifications.filter(
      (n) =>
        n.recipient_user_id === user.id ||
        (user.email &&
          n.recipient_email?.toLowerCase() === user.email.toLowerCase())
    );
  }, [notifications, user.authenticated, user.email, user.id]);

  const unreadCount = useMemo(
    () => myNotifications.filter((n) => !n.read).length,
    [myNotifications]
  );

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileErr('');
    setProfileMsg('');
    if (!name.trim()) {
      setProfileErr('Full name is required.');
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        name: name.trim(),
        phone: phone.trim(),
        village: village.trim(),
        taluk: taluk.trim(),
        district: district.trim(),
      });
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileErr(
        err instanceof Error ? err.message : 'Unable to save profile.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  if (isSupabaseConfigured && !user.authenticated) {
    return (
      <div className="mx-auto w-full max-w-[960px] px-5 py-10 sm:px-8">
        <section className="rounded-xl border border-[#CFE3D5] bg-white p-8 text-center dark:border-[#244D3A] dark:bg-[#131B17]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
            <User className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
            Sign in to Access Your LandTech Portal
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#77827B] dark:text-[#9AA8A0]">
            View your registered land parcels, track your submitted survey applications, read official approval or rejection notices, and manage your landholder profile.
          </p>
          <button
            type="button"
            onClick={onGoToSettings}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D]"
          >
            Sign In / Create Account
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-6 px-5 py-7 sm:px-8 sm:py-8">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Landholder Portal · {user.isAdmin ? 'Administrator Account' : 'Applicant Account'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            My Land &amp; Survey Portal
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            Track your registered parcels, submitted survey applications, official review decisions, and notifications.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-white px-3.5 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#F7F9F6] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onNewApplication}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
          >
            <FilePlus2 className="h-4 w-4" />
            New Survey Application
          </button>
        </div>
      </header>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
            My Registered Parcels
          </p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#202923] dark:text-[#ECF2EE]">
            {myParcels.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
            My Survey Applications
          </p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
            {myApplications.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <p className="text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]">
            Unread Notifications
          </p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#202923] dark:text-[#ECF2EE]">
            {unreadCount}
          </p>
        </div>
      </div>

      {/* Main Content Grid: My Applications & Parcels + Profile & Notifications */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* My Survey Applications */}
          <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-3.5 dark:border-[#232F28]">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                <h2 className="font-display text-base font-bold text-[#202923] dark:text-[#ECF2EE]">
                  My Survey Applications ({myApplications.length})
                </h2>
              </div>
            </div>

            {myApplications.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#202923] dark:text-[#ECF2EE]">
                  No survey applications submitted yet
                </p>
                <p className="mt-1 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                  Search an unregistered survey number in Land Explorer to mark your parcel boundary and submit an application.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {myApplications.map((app) => (
                  <article
                    key={app.id}
                    className="rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 dark:border-[#232F28] dark:bg-[#18221D]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                            {app.application_number}
                          </span>
                          <LandTechBadge label={app.status} />
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                          Survey No. {app.survey_number} · {app.village}, {app.taluk}, {app.district}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                          Submitted {formatDateTime(app.application_date || app.created_at)} ·{' '}
                          {typeof app.calculated_area_acres === 'number'
                            ? `${app.calculated_area_acres.toFixed(3)} acres`
                            : 'Area pending'}{' '}
                          · {app.boundary_points?.length ?? 0} boundary corners
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenApplicationInExplorer(app.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CFE3D5] bg-white px-3 text-xs font-semibold text-[#174C38] transition-colors hover:bg-[#EAF3EC] dark:border-[#244D3A] dark:bg-[#131B17] dark:text-[#B7D9A8]"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Inspect Boundary
                      </button>
                    </div>

                    {app.status === 'rejected' && app.rejection_reason && (
                      <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3 py-2 text-xs text-[#8A1B12] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <div>
                          <span className="font-semibold">Rejection Reason: </span>
                          {app.rejection_reason}
                        </div>
                      </div>
                    )}

                    {(app.status === 'approved' ||
                      app.status === 'survey_scheduled' ||
                      app.status === 'survey_in_progress' ||
                      app.status === 'completed') && (
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#CFE3D5] bg-[#EAF3EC]/70 px-3 py-2 text-xs text-[#174C38] dark:border-[#244D3A] dark:bg-[#163326] dark:text-[#B7D9A8]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Approved{app.reviewed_by_name ? ` by ${app.reviewed_by_name}` : ''}.
                          Current stage: <strong className="capitalize">{app.status.replace(/_/g, ' ')}</strong>.
                        </span>
                      </div>
                    )}

                    {/* Compact Status History */}
                    {app.status_history && app.status_history.length > 0 && (
                      <div className="mt-3 border-t border-[#E5EAE5] pt-2.5 dark:border-[#26342C]">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#525E57] dark:text-[#9AA8A0]">
                          <History className="h-3 w-3" />
                          Survey History ({app.status_history.length})
                        </div>
                        <ul className="mt-1.5 space-y-1">
                          {app.status_history.slice(-3).map((entry, idx) => (
                            <li
                              key={`${entry.changed_at}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525E57] dark:text-[#A4B3AA]"
                            >
                              <span>
                                <strong className="capitalize text-[#202923] dark:text-[#ECF2EE]">
                                  {entry.status.replace(/_/g, ' ')}
                                </strong>
                                {entry.note ? ` — ${entry.note}` : ''}
                              </span>
                              <span className="font-mono text-[10px] text-[#77827B]">
                                {formatDateTime(entry.changed_at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* My Registered Land Parcels */}
          <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-3.5 dark:border-[#232F28]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                <h2 className="font-display text-base font-bold text-[#202923] dark:text-[#ECF2EE]">
                  My Registered Land Parcels ({myParcels.length})
                </h2>
              </div>
            </div>

            {myParcels.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#77827B] dark:text-[#9AA8A0]">
                No registered land parcels are currently linked to your account.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[#E5EAE5] dark:divide-[#232F28]">
                {myParcels.map((parcel) => (
                  <div
                    key={parcel.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
                          Survey No. {parcel.surveyNumber}
                        </span>
                        <LandTechBadge label={parcel.verificationStatus} />
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                        {parcel.ownerName} · {parcel.village}, {parcel.taluk}
                      </p>
                      <p className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                        {parcel.areaAcres.toFixed(2)} acres ({acresToHectares(parcel.areaAcres)} ha) · {parcel.landType}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onExploreParcel(parcel.surveyNumber)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3 text-xs font-semibold text-[#202923] hover:bg-[#EAF3EC] hover:text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Open in Explorer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Profile + Notifications */}
        <div className="space-y-6 lg:col-span-4">
          {/* Notifications */}
          <section className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-3 dark:border-[#232F28]">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
                <h2 className="font-display text-sm font-bold text-[#202923] dark:text-[#ECF2EE]">
                  Notifications
                </h2>
              </div>
              {unreadCount > 0 && (
                <span className="rounded-md bg-[#EAF3EC] px-2 py-0.5 text-[11px] font-semibold text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
                  {unreadCount} new
                </span>
              )}
            </div>

            {myNotifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#77827B] dark:text-[#9AA8A0]">
                No notifications yet. Decisions and status updates appear here automatically.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {myNotifications.slice(0, 6).map((n) => (
                  <li
                    key={n.id}
                    className={`rounded-lg border p-3 text-xs ${
                      n.read
                        ? 'border-[#E5EAE5] bg-[#FAFBF9] dark:border-[#232F28] dark:bg-[#18221D]'
                        : 'border-[#CFE3D5] bg-[#F4F9F5] dark:border-[#244D3A] dark:bg-[#162920]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                        {n.title}
                      </p>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => onMarkNotificationRead(n.id)}
                          className="shrink-0 text-[11px] font-semibold text-[#174C38] hover:underline dark:text-[#B7D9A8]"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#525E57] dark:text-[#A4B3AA]">
                      {n.message}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-[#77827B]">
                      {formatDateTime(n.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* User Profile Form */}
          <section className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
            <div className="flex items-center gap-2 border-b border-[#E5EAE5] pb-3 dark:border-[#232F28]">
              <User className="h-4 w-4 text-[#174C38] dark:text-[#B7D9A8]" />
              <h2 className="font-display text-sm font-bold text-[#202923] dark:text-[#ECF2EE]">
                My Profile
              </h2>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Full Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Registered Email
                </label>
                <input
                  value={user.email}
                  readOnly
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3 text-xs text-[#77827B] dark:border-[#26342C] dark:bg-[#161F1A] dark:text-[#9AA8A0]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Phone Number
                </label>
                <input
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="10-digit mobile number"
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 font-mono text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    Village
                  </label>
                  <input
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="Village"
                    className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    Taluk
                  </label>
                  <input
                    value={taluk}
                    onChange={(e) => setTaluk(e.target.value)}
                    placeholder="Taluk"
                    className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  District
                </label>
                <input
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="District"
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-xs text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>

              {profileErr && (
                <p className="flex items-center gap-1.5 rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {profileErr}
                </p>
              )}
              {profileMsg && (
                <p className="flex items-center gap-1.5 rounded-lg bg-[#EAF3EC] px-3 py-2 text-xs text-[#174C38] dark:bg-[#163326] dark:text-[#B7D9A8]">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  {profileMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Profile
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
