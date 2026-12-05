import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  INITIAL_LAND_RECORDS,
  INITIAL_SURVEY_APPLICATIONS,
  INITIAL_WORKSPACE_ACTIVITIES,
} from './data/landRecords';
import { isSupabaseConfigured, supabase } from './lib/supabaseClient';
import {
  deleteLandParcelService,
  fetchLandParcelsService,
  fetchNotificationsService,
  fetchSurveyApplicationByIdService,
  fetchSurveyApplicationsService,
  markNotificationReadService,
  registerLandParcelService,
  resolveAuthenticatedUserProfile,
  reviewSurveyApplicationService,
  saveAdminBoundaryRevisionService,
  searchLandParcel,
  submitSurveyApplicationService,
  updateLandParcelService,
  updateUserProfileService,
  verifyLandParcelService,
} from './services/landTechServices';
import type {
  ApplicationNotification,
  ApplicationStatus,
  LandParcelRecord,
  PageName,
  SurveyApplicationInput,
  SurveyApplicationRecord,
  ToastNotice,
  UserProfile,
  WorkspaceActivity,
} from './types';
import { LandTechSidebar } from './components/LandTechSidebar';
import { LandTechTopbar } from './components/LandTechTopbar';
import { ToastNotifications } from './components/ToastNotifications';
import { HistoricalImageryPage } from './pages/HistoricalImageryPage';
import { LandExplorerPage } from './pages/LandExplorerPage';
import { LandTechDashboard } from './pages/LandTechDashboard';
import { LandTechRecordsPage } from './pages/LandTechRecordsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SurveyApplicationsPage } from './pages/SurveyApplicationsPage';
import { UserPortalPage } from './pages/UserPortalPage';

const PARCELS_KEY = 'landtech_parcels_v2';
const APPS_KEY = 'landtech_applications_v3';
const ACTIVITIES_KEY = 'landtech_activities_v2';
const NOTIFS_KEY = 'landtech_notifications_v1';
const THEME_KEY = 'landtech_theme_v2';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getDefaultUnauthenticatedUser(): UserProfile {
  if (isSupabaseConfigured) {
    // Live Supabase Mode: unauthenticated visitors are NOT administrators
    return {
      id: undefined,
      name: 'Guest',
      email: 'Sign in via Settings',
      avatar: '',
      role: 'user',
      authenticated: false,
      isAdmin: false,
    };
  }
  // Demo / Local Preview Mode only
  return {
    id: 'ADMIN-OFFICE-01',
    name: 'Admin',
    email: 'Karnataka Survey Office (Demo)',
    avatar: '',
    role: 'admin',
    authenticated: false,
    isAdmin: true,
  };
}

export default function App() {
  const [activePage, setActivePage] = useState<PageName>('Dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = readLocal<string>(THEME_KEY, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [user, setUser] = useState<UserProfile>(() =>
    getDefaultUnauthenticatedUser()
  );

  // Strict Live vs Demo separation: Live Supabase Mode NEVER seeds hardcoded demo data
  const [parcels, setParcels] = useState<LandParcelRecord[]>(() =>
    isSupabaseConfigured
      ? []
      : readLocal<LandParcelRecord[]>(PARCELS_KEY, INITIAL_LAND_RECORDS)
  );
  const [applications, setApplications] = useState<SurveyApplicationRecord[]>(
    () =>
      isSupabaseConfigured
        ? []
        : readLocal<SurveyApplicationRecord[]>(
            APPS_KEY,
            INITIAL_SURVEY_APPLICATIONS
          )
  );
  const [activities, setActivities] = useState<WorkspaceActivity[]>(() =>
    isSupabaseConfigured
      ? []
      : readLocal<WorkspaceActivity[]>(
          ACTIVITIES_KEY,
          INITIAL_WORKSPACE_ACTIVITIES
        )
  );
  const [notifications, setNotifications] = useState<ApplicationNotification[]>(
    () =>
      isSupabaseConfigured
        ? []
        : readLocal<ApplicationNotification[]>(NOTIFS_KEY, [])
  );

  // Land Explorer search state
  const [searchText, setSearchText] = useState('');
  const [searchedLand, setSearchedLand] = useState<LandParcelRecord | null>(
    null
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');

  // Admin "Open in Explorer" selected application context (by unique Application ID)
  const [selectedApplication, setSelectedApplication] =
    useState<SurveyApplicationRecord | null>(null);
  const [selectedApplicationLoading, setSelectedApplicationLoading] =
    useState(false);

  // Loading indicators for live Supabase sync
  const [parcelsLoading, setParcelsLoading] = useState(false);
  const [applicationsLoading, setApplicationsLoading] = useState(false);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback(
    (
      title: string,
      description?: string,
      variant: ToastNotice['variant'] = 'success'
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Sync theme to document root for Tailwind v4 `@custom-variant dark`
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_KEY, JSON.stringify(theme));
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Persist local workspace data ONLY in Demo Mode (never mix localStorage with Live DB)
  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      window.localStorage.setItem(PARCELS_KEY, JSON.stringify(parcels));
    } catch {
      // ignore
    }
  }, [parcels]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      window.localStorage.setItem(APPS_KEY, JSON.stringify(applications));
    } catch {
      // ignore
    }
  }, [applications]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      window.localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(activities));
    } catch {
      // ignore
    }
  }, [activities]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      window.localStorage.setItem(NOTIFS_KEY, JSON.stringify(notifications));
    } catch {
      // ignore
    }
  }, [notifications]);

  // Live Supabase data loader (parcels, survey applications, notifications)
  const syncLiveSupabaseData = useCallback(
    async (silent = true) => {
      if (!isSupabaseConfigured) return;

      setParcelsLoading(true);
      setApplicationsLoading(true);
      try {
        const [liveParcels, liveApps, liveNotifs] = await Promise.all([
          fetchLandParcelsService([]),
          fetchSurveyApplicationsService([]),
          fetchNotificationsService([]),
        ]);

        setParcels(liveParcels);
        setApplications(liveApps);
        setNotifications(liveNotifs);

        // Derive recent activity feed from real Supabase records
        const derivedActivities: WorkspaceActivity[] = [
          ...liveApps.slice(0, 4).map((app) => ({
            id: `ACT-APP-${app.id}`,
            title: `${app.reason || 'Survey'} application (${app.application_number})`,
            location: `Survey No. ${app.survey_number} · ${app.district}`,
            time: new Date(
              app.application_date || app.created_at
            ).toLocaleDateString('en-IN'),
            status: app.status.replace(/_/g, ' '),
            tone: (app.status === 'approved' || app.status === 'completed'
              ? 'green'
              : app.status === 'rejected'
                ? 'red'
                : app.status === 'pending'
                  ? 'amber'
                  : 'blue') as WorkspaceActivity['tone'],
            surveyNumber:
              app.survey_number !== 'Pending Assignment'
                ? app.survey_number
                : undefined,
          })),
          ...liveParcels.slice(0, 3).map((parcel) => ({
            id: `ACT-PARCEL-${parcel.id}`,
            title: `Land record · ${parcel.ownerName}`,
            location: `Survey No. ${parcel.surveyNumber} · ${parcel.district}`,
            time: parcel.surveyDate || 'Registered',
            status: parcel.verificationStatus,
            tone: (parcel.verificationStatus === 'Verified'
              ? 'green'
              : 'blue') as WorkspaceActivity['tone'],
            surveyNumber: parcel.surveyNumber,
          })),
        ].slice(0, 6);

        setActivities(derivedActivities);
        if (!silent) {
          pushToast(
            'Database synchronized',
            `Loaded ${liveParcels.length} parcels and ${liveApps.length} survey applications from Supabase.`,
            'info'
          );
        }
      } catch (err) {
        pushToast(
          'Database sync failed',
          err instanceof Error
            ? err.message
            : 'Unable to load records from Supabase.',
          'error'
        );
      } finally {
        setParcelsLoading(false);
        setApplicationsLoading(false);
      }
    },
    [pushToast]
  );

  // Sync Supabase Auth session & trusted database role + initial live data load
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let mounted = true;
    const handleAuthUser = async (
      authUser: Parameters<typeof resolveAuthenticatedUserProfile>[0] | null
    ) => {
      if (!mounted) return;
      if (!authUser) {
        setUser(getDefaultUnauthenticatedUser());
        setApplications([]);
        setNotifications([]);
        // Still load public land_parcels for Land Explorer & Land Records
        void syncLiveSupabaseData(true);
        return;
      }

      const resolvedProfile = await resolveAuthenticatedUserProfile(authUser);

console.log('[LandTech Admin Check]', {
  signedInUserId: authUser.id,
  email: authUser.email,
  role: resolvedProfile.role,
  isAdmin: resolvedProfile.isAdmin,
});


      if (!mounted) return;
      setUser(resolvedProfile);
      await syncLiveSupabaseData(true);
    };

    supabase.auth
      .getUser()
      .then(({ data }) => void handleAuthUser(data.user ?? null));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setSelectedApplication(null);
      }
      void handleAuthUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [syncLiveSupabaseData]);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSelectedApplication(null);
    pushToast('Signed out', 'You have signed out of your LandTech account.', 'info');
  };

  const clearApplicationUrlParam = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('applicationId')) {
        url.searchParams.delete('applicationId');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore history errors in sandboxed iframes
    }
  }, []);

  const handleCloseSelectedApplication = useCallback(() => {
    setSelectedApplication(null);
    clearApplicationUrlParam();
  }, [clearApplicationUrlParam]);

  // Admin "Open in Explorer": opens Land Explorer directly at the selected application's exact submitted boundary
  const handleOpenApplicationInExplorer = useCallback(
    async (applicationId: string) => {
      setActivePage('Land Explorer');
      setMobileMenuOpen(false);
      // Clear previous parcel search so Land Explorer NEVER displays a previous parcel or default map
      setSearchedLand(null);
      setSearchMessage('');
      setSelectedApplicationLoading(true);

      try {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('applicationId', applicationId);
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore
        }

        const record = await fetchSurveyApplicationByIdService(
          applicationId,
          applications
        );
        if (record) {
          setSelectedApplication(record);
          setSearchText(record.survey_number || '');
        } else {
          setSelectedApplication(null);
          pushToast(
            'Application not found',
            `Could not retrieve application ${applicationId}.`,
            'error'
          );
        }
      } catch (err) {
        setSelectedApplication(null);
        pushToast(
          'Unable to open application',
          err instanceof Error
            ? err.message
            : 'Could not retrieve survey application.',
          'error'
        );
      } finally {
        setSelectedApplicationLoading(false);
      }
    },
    [applications, pushToast]
  );

  // Preserve selected application context if URL contains ?applicationId=...
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const appId = params.get('applicationId');
      if (appId) {
        void handleOpenApplicationInExplorer(appId);
      }
    } catch {
      // ignore
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Search land parcels (used by Topbar & Land Explorer)
  const runLandSearch = useCallback(
    async (explicitQuery?: string) => {
      const query = (explicitQuery ?? searchText).trim();
      setActivePage('Land Explorer');
      setMobileMenuOpen(false);
      setSelectedApplication(null);
      clearApplicationUrlParam();

      if (!query) {
        setSearchedLand(null);
        setSearchMessage('Please enter a survey number or village to search.');
        return;
      }

      setSearchLoading(true);
      setSearchMessage('');
      try {
        const match = await searchLandParcel(query, parcels);
        setSearchedLand(match);
        if (!match) {
          setSearchMessage(
            'This land has not been registered yet. Please apply for land registration or survey.'
          );
        }
      } catch (err) {
        setSearchedLand(null);
        setSearchMessage(
          err instanceof Error
            ? err.message
            : 'Unable to search land records. Please try again.'
        );
      } finally {
        setSearchLoading(false);
      }
    },
    [clearApplicationUrlParam, parcels, searchText]
  );

  const handleExploreParcel = useCallback(
    (surveyNumber: string) => {
      setSearchText(surveyNumber);
      void runLandSearch(surveyNumber);
    },
    [runLandSearch]
  );

  // Submit Survey Application (strictly confirmed against Supabase in Live Mode)
  const handleSubmitSurveyApplication = useCallback(
    async (input: SurveyApplicationInput) => {
      const created = await submitSurveyApplicationService(input, user);
      setApplications((prev) => [created, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `${input.reason} application submitted`,
          location: `Survey No. ${created.survey_number} · ${created.district}`,
          time: 'Just now',
          status: 'Pending',
          tone: 'amber',
          surveyNumber:
            created.survey_number !== 'Pending Assignment'
              ? created.survey_number
              : undefined,
        },
        ...prev,
      ]);
      pushToast(
        'Application submitted',
        `Reference ${created.application_number} saved with ${input.boundary_points.length} marked boundary corners.`
      );
      return created;
    },
    [pushToast, user]
  );

  const handleRefreshApplications = useCallback(async () => {
    if (isSupabaseConfigured) {
      await syncLiveSupabaseData(false);
      return;
    }
    setApplicationsLoading(true);
    try {
      const fresh = await fetchSurveyApplicationsService(applications);
      setApplications(fresh);
      pushToast('Applications refreshed', 'Showing latest survey requests.', 'info');
    } finally {
      setApplicationsLoading(false);
    }
  }, [applications, pushToast, syncLiveSupabaseData]);

  // Save Admin Boundary Revision (preserves original applicant submission untouched)
  const handleSaveBoundaryRevision = useCallback(
    async (params: {
      application: SurveyApplicationRecord;
      points: Array<{ index: number; lat: number; lng: number }>;
      geojson: GeoJSON.GeoJsonObject;
      areaAcres: number;
      areaGuntas: number;
      revisionNote: string;
    }) => {
      const { revision, updatedApplication, notification } =
        await saveAdminBoundaryRevisionService({
          ...params,
          adminUser: user,
        });

      setApplications((prev) =>
        prev.map((app) =>
          app.id === updatedApplication.id ? updatedApplication : app
        )
      );
      setSelectedApplication(updatedApplication);
      setNotifications((prev) => [notification, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Admin saved boundary revision #${revision.revision_number}`,
          location: `${updatedApplication.application_number} · Survey No. ${updatedApplication.survey_number}`,
          time: 'Just now',
          status: 'Revision Saved',
          tone: 'blue',
          surveyNumber: updatedApplication.survey_number,
        },
        ...prev,
      ]);
      pushToast(
        `Boundary Revision #${revision.revision_number} saved`,
        'Original applicant coordinates were preserved separately.'
      );
    },
    [pushToast, user]
  );

  // Admin Approve / Reject (with mandatory reason) / 7-state Workflow Transition
  const handleReviewApplicationDecision = useCallback(
    async (params: {
      application: SurveyApplicationRecord;
      nextStatus: ApplicationStatus;
      rejectionReason?: string;
      note?: string;
    }) => {
      const { updatedApplication, notification } =
        await reviewSurveyApplicationService({
          ...params,
          adminUser: user,
        });

      setApplications((prev) =>
        prev.map((app) =>
          app.id === updatedApplication.id ? updatedApplication : app
        )
      );
      setSelectedApplication(updatedApplication);
      setNotifications((prev) => [notification, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title:
            params.nextStatus === 'approved'
              ? 'Survey application approved'
              : params.nextStatus === 'rejected'
                ? 'Survey application rejected'
                : `Application moved to ${params.nextStatus.replace(/_/g, ' ')}`,
          location: `${updatedApplication.application_number} · Survey No. ${updatedApplication.survey_number}`,
          time: 'Just now',
          status: params.nextStatus.replace(/_/g, ' '),
          tone:
            params.nextStatus === 'approved' || params.nextStatus === 'completed'
              ? 'green'
              : params.nextStatus === 'rejected'
                ? 'red'
                : 'blue',
          surveyNumber: updatedApplication.survey_number,
        },
        ...prev,
      ]);

      pushToast(
        params.nextStatus === 'approved'
          ? 'Application Approved'
          : params.nextStatus === 'rejected'
            ? 'Application Rejected'
            : 'Application Status Updated',
        notification.message,
        params.nextStatus === 'rejected' ? 'info' : 'success'
      );
    },
    [pushToast, user]
  );

  const handleMarkNotificationRead = useCallback(
    (notificationId: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
      );
      void markNotificationReadService(notificationId).catch((err) => {
        pushToast(
          'Notification update failed',
          err instanceof Error ? err.message : 'Unable to mark notification read.',
          'error'
        );
      });
    },
    [pushToast]
  );

  // Land Records CRUD (wired to Supabase `land_parcels` + `parcel_boundary_revisions` in Live Mode)
  const handleAddParcel = useCallback(
    async (input: Omit<LandParcelRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
      const newParcel = await registerLandParcelService(
        input,
        user,
        parcels.length
      );
      setParcels((prev) => [newParcel, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: 'New land parcel registered',
          location: `Survey No. ${newParcel.surveyNumber} · ${newParcel.district}`,
          time: 'Just now',
          status: newParcel.verificationStatus,
          tone: 'green',
          surveyNumber: newParcel.surveyNumber,
        },
        ...prev,
      ]);
      pushToast(
        'Land parcel registered',
        `Survey No. ${newParcel.surveyNumber} saved to ${isSupabaseConfigured ? 'Supabase' : 'Karnataka records'}.`
      );
    },
    [parcels.length, pushToast, user]
  );

  const handleUpdateParcel = useCallback(
    async (params: {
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
    }) => {
      const updated = await updateLandParcelService({
        ...params,
        currentUser: user,
      });
      setParcels((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      if (searchedLand?.id === updated.id) {
        setSearchedLand(updated);
      }
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: 'Land parcel updated',
          location: `Survey No. ${updated.surveyNumber} · ${updated.district}`,
          time: 'Just now',
          status: updated.verificationStatus,
          tone: 'blue',
          surveyNumber: updated.surveyNumber,
        },
        ...prev,
      ]);
      pushToast(
        'Land parcel updated',
        `Survey No. ${updated.surveyNumber} changes saved (previous boundary preserved if modified).`
      );
    },
    [pushToast, searchedLand?.id, user]
  );

  const handleVerifyParcel = useCallback(
    async (id: string) => {
      try {
        const updatedDb = await verifyLandParcelService(id);
        let target: LandParcelRecord | undefined;

        setParcels((prev) =>
          prev.map((p) => {
            if (p.id !== id) return p;
            target = updatedDb ?? { ...p, verificationStatus: 'Verified' };
            return target;
          })
        );
        if (searchedLand?.id === id) {
          setSearchedLand((prev) =>
            updatedDb ?? (prev ? { ...prev, verificationStatus: 'Verified' } : null)
          );
        }
        if (target) {
          setActivities((prev) => [
            {
              id: `ACT-${Date.now()}`,
              title: 'Land record verified',
              location: `Survey No. ${target!.surveyNumber} · ${target!.district}`,
              time: 'Just now',
              status: 'Verified',
              tone: 'green',
              surveyNumber: target!.surveyNumber,
            },
            ...prev,
          ]);
          pushToast(
            'Parcel verified',
            `Survey No. ${target.surveyNumber} marked as Verified.`
          );
        }
      } catch (err) {
        pushToast(
          'Verification failed',
          err instanceof Error ? err.message : 'Unable to verify parcel.',
          'error'
        );
      }
    },
    [pushToast, searchedLand?.id]
  );

  const handleDeleteParcel = useCallback(
    async (id: string) => {
      try {
        await deleteLandParcelService(id);
        setParcels((prev) => prev.filter((p) => p.id !== id));
        if (searchedLand?.id === id) {
          setSearchedLand(null);
        }
        pushToast('Record removed', `Parcel ${id} was removed.`, 'info');
      } catch (err) {
        pushToast(
          'Delete failed',
          err instanceof Error ? err.message : 'Unable to remove parcel.',
          'error'
        );
      }
    },
    [pushToast, searchedLand?.id]
  );

  const handleUpdateProfile = useCallback(
    async (updates: {
      name: string;
      phone?: string;
      village?: string;
      taluk?: string;
      district?: string;
    }) => {
      if (isSupabaseConfigured && user.id) {
        await updateUserProfileService(user.id, updates);
      }
      setUser((prev) => ({
        ...prev,
        name: updates.name,
        phone: updates.phone,
        village: updates.village,
        taluk: updates.taluk,
        district: updates.district,
      }));
      pushToast('Profile updated', 'Your landholder profile has been saved.');
    },
    [pushToast, user.id]
  );

  const handleResetWorkspaceData = useCallback(() => {
    if (isSupabaseConfigured) return;
    setParcels(INITIAL_LAND_RECORDS);
    setApplications(INITIAL_SURVEY_APPLICATIONS);
    setActivities(INITIAL_WORKSPACE_ACTIVITIES);
    setSearchedLand(null);
    setSearchText('');
    pushToast('Workspace restored', 'Default Karnataka demo records restored.', 'info');
  }, [pushToast]);

  return (
    <div className="flex min-h-screen bg-[#F7F9F6] text-[#202923] dark:bg-[#0E1411] dark:text-[#ECF2EE]">
      <LandTechSidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        applicationsCount={applications.length}
        user={user}
        onSignOut={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <LandTechTopbar
          activePage={activePage}
          searchText={searchText}
          onSearchTextChange={setSearchText}
          onSearchSubmit={() => void runLandSearch()}
          theme={theme}
          onToggleTheme={() =>
            setTheme((curr) => (curr === 'light' ? 'dark' : 'light'))
          }
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          user={user}
        />

        <main className="relative z-0 min-w-0 flex-1 overflow-x-clip">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="min-h-full"
            >
              {activePage === 'Dashboard' && (
                <LandTechDashboard
                  userName={user.name}
                  parcels={parcels}
                  applications={applications}
                  activities={activities}
                  onNavigate={setActivePage}
                  onExploreParcel={handleExploreParcel}
                />
              )}

              {activePage === 'Land Explorer' && (
                <LandExplorerPage
                  parcels={parcels}
                  currentUser={user}
                  searchText={searchText}
                  onSearchTextChange={setSearchText}
                  searchedLand={searchedLand}
                  searchLoading={searchLoading}
                  searchMessage={searchMessage}
                  onRunSearch={(q) => void runLandSearch(q)}
                  onSubmitSurveyApplication={handleSubmitSurveyApplication}
                  onNavigateToApplications={() => {
                    handleCloseSelectedApplication();
                    setActivePage('Survey Applications');
                  }}
                  selectedApplication={selectedApplication}
                  selectedApplicationLoading={selectedApplicationLoading}
                  onCloseSelectedApplication={handleCloseSelectedApplication}
                  onSaveBoundaryRevision={handleSaveBoundaryRevision}
                  onReviewApplicationDecision={handleReviewApplicationDecision}
                />
              )}

              {activePage === 'Land Records' && (
                <LandTechRecordsPage
                  parcels={parcels}
                  currentUser={user}
                  loading={parcelsLoading}
                  onRefresh={
                    isSupabaseConfigured
                      ? () => void syncLiveSupabaseData(false)
                      : undefined
                  }
                  onExploreParcel={handleExploreParcel}
                  onVerifyParcel={handleVerifyParcel}
                  onAddParcel={handleAddParcel}
                  onUpdateParcel={handleUpdateParcel}
                  onDeleteParcel={handleDeleteParcel}
                />
              )}

              {activePage === 'Survey Applications' && (
                <SurveyApplicationsPage
                  applications={applications}
                  notifications={notifications}
                  loading={applicationsLoading}
                  onRefresh={() => void handleRefreshApplications()}
                  onNewApplication={() => {
                    handleCloseSelectedApplication();
                    setActivePage('Land Explorer');
                  }}
                  onOpenApplicationInExplorer={(appId) =>
                    void handleOpenApplicationInExplorer(appId)
                  }
                  onMarkNotificationRead={handleMarkNotificationRead}
                />
              )}

              {activePage === 'My Portal' && (
                <UserPortalPage
                  user={user}
                  parcels={parcels}
                  applications={applications}
                  notifications={notifications}
                  loading={parcelsLoading || applicationsLoading}
                  onRefresh={() => void handleRefreshApplications()}
                  onExploreParcel={handleExploreParcel}
                  onOpenApplicationInExplorer={(appId) =>
                    void handleOpenApplicationInExplorer(appId)
                  }
                  onNewApplication={() => {
                    handleCloseSelectedApplication();
                    setActivePage('Land Explorer');
                  }}
                  onGoToSettings={() => setActivePage('Settings')}
                  onMarkNotificationRead={handleMarkNotificationRead}
                  onUpdateProfile={handleUpdateProfile}
                />
              )}

              {activePage === 'Historical Imagery' && (
                <HistoricalImageryPage parcels={parcels} />
              )}

              {activePage === 'Reports' && (
                <ReportsPage
                  parcels={parcels}
                  applications={applications}
                  onExportSuccess={() =>
                    pushToast(
                      'CSV exported',
                      'Karnataka land parcel report downloaded.'
                    )
                  }
                />
              )}

              {activePage === 'Settings' && (
                <SettingsPage
                  theme={theme}
                  onToggleTheme={() =>
                    setTheme((curr) => (curr === 'light' ? 'dark' : 'light'))
                  }
                  user={user}
                  onResetWorkspaceData={handleResetWorkspaceData}
                  onSignOut={() => void handleSignOut()}
                  onAuthChanged={() => void syncLiveSupabaseData(true)}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ToastNotifications
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((item) => item.id !== id))
        }
      />
    </div>
  );
}
