import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const EXPECTED_SUPABASE_PROJECT_REF = 'dyhvpfvpzmhsipxeybzh';
export const EXPECTED_SUPABASE_URL = `https://${EXPECTED_SUPABASE_PROJECT_REF}.supabase.co`;

const env = import.meta.env as Record<string, string | undefined>;

const rawUrl = (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const rawAnonKey = (
  env.VITE_SUPABASE_ANON_KEY ||
  env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

function extractProjectRef(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export const SUPABASE_URL = rawUrl;
export const SUPABASE_ANON_KEY = rawAnonKey;
// Backward-compatible alias used by existing tile/Edge Function helpers
export const SUPABASE_KEY = rawAnonKey;

export const detectedProjectRef = extractProjectRef(SUPABASE_URL);

export const isProjectRefMatched =
  Boolean(detectedProjectRef) &&
  detectedProjectRef === EXPECTED_SUPABASE_PROJECT_REF;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: `landtech-auth-${detectedProjectRef || EXPECTED_SUPABASE_PROJECT_REF}`,
      },
    })
  : null;

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

/**
 * Translates raw Supabase / PostgREST / PostgreSQL errors into clear, actionable messages
 * without exposing sensitive internal details.
 */
export function formatSupabaseError(
  error: unknown,
  actionLabel = 'complete database operation'
): string {
  if (!error) {
    return `Unable to ${actionLabel}.`;
  }

  const err = error as SupabaseErrorLike;
  const code = String(err.code || '').toUpperCase();
  const message = String(err.message || '');
  const lowerMsg = message.toLowerCase();

  if (
    code === 'PGRST301' ||
    lowerMsg.includes('jwt expired') ||
    lowerMsg.includes('invalid jwt') ||
    err.status === 401
  ) {
    return 'Your sign-in session has expired. Please sign in again in Settings to continue.';
  }

  if (code === '42501' || lowerMsg.includes('row-level security')) {
    return `Permission denied while trying to ${actionLabel}. Please confirm you are signed in with the required account permissions and that the latest LandTech SQL migration has been applied.`;
  }

  if (code === '42P01' || code === 'PGRST205' || lowerMsg.includes('could not find the table')) {
    return `Required database table is missing while trying to ${actionLabel}. Run the LandTech SQL migration in Supabase SQL Editor for project ${EXPECTED_SUPABASE_PROJECT_REF}.`;
  }

  if (code === '42703' || code === 'PGRST204' || lowerMsg.includes('could not find the') && lowerMsg.includes('column')) {
    return `Database schema is missing a required column while trying to ${actionLabel} (${message}). Apply the latest LandTech SQL migration in Supabase SQL Editor.`;
  }

  if (code === '23505' || lowerMsg.includes('duplicate key')) {
    return `A conflicting record already exists while trying to ${actionLabel}. Please check the survey number or application reference and try again.`;
  }

  if (code === '23503' || lowerMsg.includes('foreign key')) {
    return `A referenced record could not be found while trying to ${actionLabel}. Refresh and try again.`;
  }

  if (code === '23514' || lowerMsg.includes('check constraint')) {
    return `Submitted data did not satisfy database validation rules (${message}).`;
  }

  if (
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('load failed')
  ) {
    return `Unable to reach Supabase project ${EXPECTED_SUPABASE_PROJECT_REF}. Check your internet connection and VITE_SUPABASE_URL.`;
  }

  return message || `Unable to ${actionLabel}.`;
}

export interface SupabaseDiagnosticReport {
  mode: 'live' | 'demo';
  projectRef: string | null;
  expectedProjectRef: string;
  projectMatched: boolean;
  authenticated: boolean;
  userEmail: string | null;
  tables: {
    land_parcels: { ok: boolean; count: number | null; detail: string };
    survey_applications: { ok: boolean; count: number | null; detail: string };
    profiles: { ok: boolean; detail: string };
  };
  earthEngine: { ok: boolean; detail: string };
  checkedAt: string;
}

/**
 * Runs a real, non-destructive diagnostic check against Supabase tables and the Earth Engine Edge Function.
 */
export async function runSupabaseDiagnostics(): Promise<SupabaseDiagnosticReport> {
  const checkedAt = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    return {
      mode: 'demo',
      projectRef: detectedProjectRef,
      expectedProjectRef: EXPECTED_SUPABASE_PROJECT_REF,
      projectMatched: false,
      authenticated: false,
      userEmail: null,
      tables: {
        land_parcels: {
          ok: false,
          count: null,
          detail: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not configured.',
        },
        survey_applications: {
          ok: false,
          count: null,
          detail: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not configured.',
        },
        profiles: {
          ok: false,
          detail: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not configured.',
        },
      },
      earthEngine: {
        ok: false,
        detail: 'Supabase client is not configured.',
      },
      checkedAt,
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const authUser = sessionData.session?.user ?? null;

  const [parcelsRes, appsRes, profilesRes] = await Promise.all([
    supabase.from('land_parcels').select('id', { count: 'exact', head: true }),
    supabase
      .from('survey_applications')
      .select('id', { count: 'exact', head: true }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
  ]);

  let eeOk = false;
  let eeDetail = 'Sign in to run an authenticated Earth Engine health check.';
  if (sessionData.session) {
    try {
      const { data: eeData, error: eeErr } = await supabase.functions.invoke(
        'earth-engine',
        { body: { action: 'health' } }
      );
      if (eeErr) {
        eeDetail = eeErr.message || 'Earth Engine Edge Function returned an error.';
      } else if (eeData?.success && eeData?.earthEngineConnected) {
        eeOk = true;
        eeDetail = `Connected to Google Earth Engine (${eeData.project || 'landtech'}).`;
      } else {
        eeDetail = eeData?.message || 'Earth Engine health check did not confirm connection.';
      }
    } catch (err) {
      eeDetail =
        err instanceof Error ? err.message : 'Unable to reach earth-engine Edge Function.';
    }
  }

  return {
    mode: 'live',
    projectRef: detectedProjectRef,
    expectedProjectRef: EXPECTED_SUPABASE_PROJECT_REF,
    projectMatched: isProjectRefMatched,
    authenticated: Boolean(authUser),
    userEmail: authUser?.email ?? null,
    tables: {
      land_parcels: parcelsRes.error
        ? {
            ok: false,
            count: null,
            detail: formatSupabaseError(parcelsRes.error, 'read land_parcels'),
          }
        : {
            ok: true,
            count: parcelsRes.count ?? 0,
            detail: `Accessible (${parcelsRes.count ?? 0} records visible).`,
          },
      survey_applications: appsRes.error
        ? {
            ok: false,
            count: null,
            detail: formatSupabaseError(appsRes.error, 'read survey_applications'),
          }
        : {
            ok: true,
            count: appsRes.count ?? 0,
            detail: authUser
              ? `Accessible (${appsRes.count ?? 0} applications visible to your account).`
              : 'Table reachable. Sign in to view or submit survey applications.',
          },
      profiles: profilesRes.error
        ? {
            ok: false,
            detail: formatSupabaseError(profilesRes.error, 'read profiles'),
          }
        : {
            ok: true,
            detail: authUser
              ? 'Accessible and linked to authenticated user.'
              : 'Table reachable. Sign in to load your account role and profile.',
          },
    },
    earthEngine: { ok: eeOk, detail: eeDetail },
    checkedAt,
  };
}
