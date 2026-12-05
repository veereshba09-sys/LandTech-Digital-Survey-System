import type { User } from '@supabase/supabase-js';
import {
  formatSupabaseError,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabaseClient';
import type { ApplicationNotification, UserProfile } from '../types';

/**
 * Loads the authenticated user's trusted role and profile from `public.profiles`
 * (or legacy `public.user_profiles`) + server-controlled `app_metadata.role`.
 *
 * SECURITY: Never trusts client-editable `user_metadata.role` for admin access.
 * Defaults strictly to `'user'` when no explicit admin assignment exists.
 */
export async function resolveAuthenticatedUserProfile(
  authUser: User
): Promise<UserProfile> {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (authUser.app_metadata ?? {}) as Record<string, unknown>;

  const fallbackName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    authUser.email?.split('@')[0] ||
    'LandTech User';

  const avatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    '';

  let role: 'admin' | 'user' =
    typeof appMeta.role === 'string' && appMeta.role.toLowerCase() === 'admin'
      ? 'admin'
      : 'user';

  let fullName = fallbackName;
  let phone = '';
  let village = '';
  let taluk = '';
  let district = '';

  if (isSupabaseConfigured && supabase) {
    // Primary profile table: public.profiles
    const { data: profileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, phone, village, taluk, district')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!profileErr && profileRow) {
      if (profileRow.role === 'admin') role = 'admin';
      if (typeof profileRow.full_name === 'string' && profileRow.full_name.trim()) {
        fullName = profileRow.full_name.trim();
      }
      if (typeof profileRow.phone === 'string') phone = profileRow.phone;
      if (typeof profileRow.village === 'string') village = profileRow.village;
      if (typeof profileRow.taluk === 'string') taluk = profileRow.taluk;
      if (typeof profileRow.district === 'string') district = profileRow.district;
    } else if (!profileErr && !profileRow) {
      // Auto-create standard 'user' profile row on first sign-in if table exists
      await supabase
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            full_name: fallbackName,
            email: authUser.email ?? null,
            role: 'user',
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
    } else {
      // Backward compatibility: check legacy public.user_profiles if public.profiles not yet migrated
      const { data: legacyRow } = await supabase
        .from('user_profiles')
        .select('role, full_name')
        .eq('id', authUser.id)
        .maybeSingle();
      if (legacyRow?.role === 'admin') role = 'admin';
      if (typeof legacyRow?.full_name === 'string' && legacyRow.full_name.trim()) {
        fullName = legacyRow.full_name.trim();
      }
    }
  }

  return {
    id: authUser.id,
    name: fullName,
    email: authUser.email || '',
    avatar,
    phone,
    village,
    taluk,
    district,
    role,
    authenticated: true,
    isAdmin: role === 'admin',
  };
}

/**
 * Updates non-privileged profile fields for the currently signed-in user in `public.profiles`.
 * Role cannot be changed from the client.
 */
export async function updateUserProfileService(
  userId: string,
  updates: {
    name: string;
    phone?: string;
    village?: string;
    taluk?: string;
    district?: string;
  }
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || user.id !== userId) {
    throw new Error('You can only update your own signed-in profile.');
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: updates.name.trim(),
      phone: updates.phone?.trim() || null,
      village: updates.village?.trim() || null,
      taluk: updates.taluk?.trim() || null,
      district: updates.district?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (error) {
    throw new Error(formatSupabaseError(error, 'update profile'));
  }
}

/**
 * Fetches notifications for the authenticated user from Supabase `application_notifications`.
 */
export async function fetchNotificationsService(
  localFallback: ApplicationNotification[]
): Promise<ApplicationNotification[]> {
  if (!isSupabaseConfigured || !supabase) {
    return localFallback;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];

  const { data, error } = await supabase
    .from('application_notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.warn('Unable to load application notifications:', error.message);
    return [];
  }

  return Array.isArray(data) ? (data as ApplicationNotification[]) : [];
}

/**
 * Marks a notification as read in Supabase `application_notifications`.
 */
export async function markNotificationReadService(
  notificationId: string
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const { error } = await supabase
    .from('application_notifications')
    .update({ read: true })
    .eq('id', notificationId);

  if (error) {
    throw new Error(formatSupabaseError(error, 'mark notification as read'));
  }
}
