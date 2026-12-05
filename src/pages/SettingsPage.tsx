import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  EXPECTED_SUPABASE_PROJECT_REF,
  EXPECTED_SUPABASE_URL,
  SUPABASE_URL,
  type SupabaseDiagnosticReport,
  detectedProjectRef,
  isProjectRefMatched,
  isSupabaseConfigured,
  runSupabaseDiagnostics,
  supabase,
} from '../lib/supabaseClient';
import type { UserProfile } from '../types';

interface SettingsPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: UserProfile;
  onResetWorkspaceData: () => void;
  onSignOut: () => void;
  onAuthChanged?: () => void;
}

export function SettingsPage({
  theme,
  onToggleTheme,
  user,
  onResetWorkspaceData,
  onSignOut,
  onAuthChanged,
}: SettingsPageProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const [diagLoading, setDiagLoading] = useState(false);
  const [diagnostics, setDiagnostics] =
    useState<SupabaseDiagnosticReport | null>(null);

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || authLoading) return;
    setAuthError('');
    setAuthNotice('');

    if (!email.trim() || password.length < 6) {
      setAuthError('Enter a valid email and a password of at least 6 characters.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authTab === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setAuthError(error.message);
        } else {
          setAuthNotice('Signed in successfully. Loading your LandTech records...');
          setPassword('');
          onAuthChanged?.();
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || email.trim().split('@')[0],
            },
          },
        });
        if (error) {
          setAuthError(error.message);
        } else if (data.session) {
          setAuthNotice('Account created and signed in.');
          setPassword('');
          onAuthChanged?.();
        } else {
          setAuthNotice(
            'Account created. Check your email inbox to confirm your address before signing in.'
          );
          setPassword('');
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRunDiagnostics = async () => {
    if (diagLoading) return;
    setDiagLoading(true);
    try {
      const report = await runSupabaseDiagnostics();
      setDiagnostics(report);
    } finally {
      setDiagLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[960px] space-y-6 px-5 py-7 sm:px-8 sm:py-8">
      <header>
        <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
          Workspace Preferences &amp; Database Integration
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
          Manage account authentication, Supabase project connectivity ({EXPECTED_SUPABASE_PROJECT_REF}), Google Earth Engine, and interface theme.
        </p>
      </header>

      {/* Supabase Authentication */}
      <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE5] pb-4 dark:border-[#232F28]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                LandTech Account &amp; Session
              </h2>
              <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                {isSupabaseConfigured
                  ? user.authenticated
                    ? `Signed in as ${user.name} (${user.email}) · Role: ${user.isAdmin ? 'Administrator' : 'Standard User'}`
                    : 'Sign in with your Supabase account to submit survey applications, access My Portal, or review applications as an Administrator.'
                  : 'Demo Mode active. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable real Supabase Authentication.'}
              </p>
            </div>
          </div>

          {isSupabaseConfigured && user.authenticated && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F7C9C6] bg-[#FDECEC] px-3.5 text-xs font-semibold text-[#B42318] transition-colors hover:bg-[#FAD6D4] dark:border-[#592424] dark:bg-[#381818] dark:text-[#FCA5A5]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
        </div>

        {isSupabaseConfigured && !user.authenticated && (
          <div className="mt-5 space-y-4">
            <div className="inline-flex rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-1 dark:border-[#26342C] dark:bg-[#18221D]">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  authTab === 'signin'
                    ? 'bg-white text-[#174C38] shadow-xs dark:bg-[#131B17] dark:text-[#B7D9A8]'
                    : 'text-[#77827B]'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signup');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  authTab === 'signup'
                    ? 'bg-white text-[#174C38] shadow-xs dark:bg-[#131B17] dark:text-[#B7D9A8]'
                    : 'text-[#77827B]'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create Account
              </button>
            </div>

            <form
              onSubmit={(e) => void handleEmailAuth(e)}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              {authTab === 'signup' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="mt-1 h-9 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                />
              </div>

              {authError && (
                <p
                  role="alert"
                  className="sm:col-span-2 flex items-center gap-2 rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#B42318] dark:bg-[#381818] dark:text-[#FCA5A5]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {authError}
                </p>
              )}
              {authNotice && (
                <p className="sm:col-span-2 flex items-center gap-2 rounded-lg bg-[#EAF3EC] px-3 py-2 text-xs text-[#174C38] dark:bg-[#163326] dark:text-[#B7D9A8]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {authNotice}
                </p>
              )}

              <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-xs font-semibold text-white hover:bg-[#123D2D] disabled:opacity-60"
                >
                  {authLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {authTab === 'signin' ? 'Sign In with Email' : 'Create Account'}
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-4 text-xs font-semibold text-[#202923] hover:bg-[#F7F9F6] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
                >
                  Continue with Google
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Supabase & Earth Engine Connection Diagnostics */}
      <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF3EC] text-[#174C38] dark:bg-[#1B3528] dark:text-[#B7D9A8]">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Supabase Database &amp; Google Earth Engine Connection
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
                {isSupabaseConfigured
                  ? isProjectRefMatched
                    ? `Live Supabase Mode active — connected to project ${detectedProjectRef} (${SUPABASE_URL}). Demo sample records are disabled.`
                    : `Live Supabase Mode active (${SUPABASE_URL}), but expected project ref is ${EXPECTED_SUPABASE_PROJECT_REF}. Verify VITE_SUPABASE_URL.`
                  : `Currently running in Demo / Local Preview Mode because VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set. Set VITE_SUPABASE_URL=${EXPECTED_SUPABASE_URL} and VITE_SUPABASE_ANON_KEY from your Supabase Dashboard (Project Settings → API) to connect live tables.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={diagLoading}
            onClick={() => void handleRunDiagnostics()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-3.5 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] disabled:opacity-60 dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
            Test Live Connection
          </button>
        </div>

        {diagnostics && (
          <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-[#E5EAE5] bg-[#FAFBF9] p-4 text-xs sm:grid-cols-2 dark:border-[#232F28] dark:bg-[#18221D]">
            <div className="space-y-1">
              <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                land_parcels Table
              </p>
              <p
                className={
                  diagnostics.tables.land_parcels.ok
                    ? 'text-[#174C38] dark:text-[#B7D9A8]'
                    : 'text-[#B42318] dark:text-[#FCA5A5]'
                }
              >
                {diagnostics.tables.land_parcels.detail}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                survey_applications Table
              </p>
              <p
                className={
                  diagnostics.tables.survey_applications.ok
                    ? 'text-[#174C38] dark:text-[#B7D9A8]'
                    : 'text-[#B42318] dark:text-[#FCA5A5]'
                }
              >
                {diagnostics.tables.survey_applications.detail}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                profiles Table
              </p>
              <p
                className={
                  diagnostics.tables.profiles.ok
                    ? 'text-[#174C38] dark:text-[#B7D9A8]'
                    : 'text-[#B42318] dark:text-[#FCA5A5]'
                }
              >
                {diagnostics.tables.profiles.detail}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[#202923] dark:text-[#ECF2EE]">
                earth-engine Edge Function
              </p>
              <p
                className={
                  diagnostics.earthEngine.ok
                    ? 'text-[#174C38] dark:text-[#B7D9A8]'
                    : 'text-[#8A5A00] dark:text-[#F4CB73]'
                }
              >
                {diagnostics.earthEngine.detail}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
              Interface Appearance
            </h2>
            <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
              Switch between Light Off-White and Deep Forest Dark themes.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] px-4 text-xs font-semibold text-[#202923] transition-colors hover:bg-[#EAF3EC] hover:text-[#174C38] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#ECF2EE]"
          >
            {theme === 'light' ? (
              <>
                <Moon className="h-4 w-4" />
                Switch to Dark Mode
              </>
            ) : (
              <>
                <Sun className="h-4 w-4" />
                Switch to Light Mode
              </>
            )}
          </button>
        </div>
      </section>

      {/* Local Demo Data Reset (only displayed in Demo Mode so Live DB is never confused with demo data) */}
      {!isSupabaseConfigured && (
        <section className="rounded-xl border border-[#E5EAE5] bg-white p-6 dark:border-[#232F28] dark:bg-[#131B17]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
                Reset Demo Workspace Records
              </h2>
              <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
                Restore the default Karnataka sample parcels and survey applications stored locally in this browser (Demo Mode only).
              </p>
            </div>
            <button
              type="button"
              onClick={onResetWorkspaceData}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5EAE5] bg-white px-3.5 text-xs font-semibold text-[#525E57] transition-colors hover:border-[#F7C9C6] hover:bg-[#FDECEC] hover:text-[#B42318] dark:border-[#26342C] dark:bg-[#18221D] dark:text-[#A4B3AA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Demo Data
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
