-- ============================================================================
-- LandTech Phase 5 Migration: Complete Supabase Database Integration & Hardened RLS
-- Target Supabase Project Ref: dyhvpfvpzmhsipxeybzh
--
-- SAFE & NON-DESTRUCTIVE:
--   - Uses CREATE TABLE IF NOT EXISTS / ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
--   - Never drops or truncates existing tables or user records.
--   - Enforces Row Level Security (RLS) on every table with server-trusted roles.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Shared updated_at trigger helper
-- ----------------------------------------------------------------------------
create or replace function public.landtech_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Trusted User Profiles Table (source of truth for 'user' vs 'admin' role)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  phone text,
  village text,
  taluk text,
  district text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists public.profiles
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists role text not null default 'user',
  add column if not exists phone text,
  add column if not exists village text,
  add column if not exists taluk text,
  add column if not exists district text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Auto-create standard 'user' profile when a new Supabase Auth user registers
create or replace function public.handle_new_landtech_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.email,
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_landtech on auth.users;
create trigger on_auth_user_created_landtech
  after insert on auth.users
  for each row execute function public.handle_new_landtech_user();

-- Hardened Admin Verification Helper:
-- Checks ONLY server-controlled app_metadata.role OR public.profiles.role.
-- NEVER trusts client-editable user_metadata.role.
create or replace function public.is_landtech_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    );
$$;

-- Prevent regular users from self-escalating their role column via client UPDATE
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and auth.role() <> 'service_role'
     and not public.is_landtech_admin() then
    raise exception 'Only administrators or database service role can modify user roles.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.landtech_set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Land Parcels Table & Parcel Boundary Revision History
-- ----------------------------------------------------------------------------
create table if not exists public.land_parcels (
  id uuid primary key default gen_random_uuid(),
  survey_number text not null,
  village text not null,
  taluk text not null,
  district text not null,
  state text not null default 'Karnataka',
  owner_name text not null,
  owner_phone text,
  owner_user_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  area_acres numeric(10, 3) not null default 0,
  land_type text not null default 'Agricultural · Irrigated',
  survey_date date,
  verification_status text not null default 'Pending Verification',
  latitude double precision not null,
  longitude double precision not null,
  boundary_geojson jsonb,
  boundary_points jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists public.land_parcels
  add column if not exists state text not null default 'Karnataka',
  add column if not exists owner_phone text,
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists boundary_points jsonb,
  add column if not exists notes text,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_land_parcels_survey_number
  on public.land_parcels (survey_number);
create index if not exists idx_land_parcels_village_district
  on public.land_parcels (village, district);
create index if not exists idx_land_parcels_owner_user_id
  on public.land_parcels (owner_user_id);

drop trigger if exists trg_land_parcels_updated_at on public.land_parcels;
create trigger trg_land_parcels_updated_at
  before update on public.land_parcels
  for each row execute function public.landtech_set_updated_at();

-- Preserves previous parcel boundary versions whenever an admin updates a parcel boundary
create table if not exists public.parcel_boundary_revisions (
  id uuid primary key default gen_random_uuid(),
  parcel_id uuid not null references public.land_parcels(id) on delete cascade,
  revision_number integer not null,
  previous_boundary_geojson jsonb,
  previous_boundary_points jsonb,
  previous_area_acres numeric(10, 3),
  changed_by uuid references auth.users(id) on delete set null,
  changed_by_name text,
  revision_note text,
  created_at timestamptz not null default now(),
  unique (parcel_id, revision_number)
);

create index if not exists idx_parcel_boundary_revisions_parcel_id
  on public.parcel_boundary_revisions (parcel_id, revision_number desc);

-- ----------------------------------------------------------------------------
-- 4. Survey Applications, Immutable Admin Boundary Revisions & Notifications
-- ----------------------------------------------------------------------------
create table if not exists public.survey_applications (
  id uuid primary key default gen_random_uuid(),
  application_number text not null unique default (
    'LT-' || extract(year from now())::int::text || '-' || lpad((floor(random() * 90000 + 10000))::int::text, 5, '0')
  ),
  applicant_id uuid references auth.users(id) on delete set null,
  applicant_name text not null,
  applicant_email text,
  phone text not null,
  survey_number text not null default 'Pending Assignment',
  village text not null,
  taluk text not null,
  district text not null,
  application_type text not null default 'new_survey',
  reason text not null default 'New survey',
  status text not null default 'pending',
  owner_approval_status text not null default 'pending',
  parcel_id uuid references public.land_parcels(id) on delete set null,
  boundary_points jsonb,
  boundary_geojson jsonb,
  declared_area_acres numeric(10, 3),
  calculated_area_acres numeric(10, 3),
  calculated_area_guntas numeric(10, 2),
  ownership_details text,
  additional_info text,
  supporting_documents jsonb not null default '[]'::jsonb,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_by_name text,
  reviewed_at timestamptz,
  rejection_reason text,
  status_history jsonb not null default '[]'::jsonb,
  application_date timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists public.survey_applications
  add column if not exists applicant_email text,
  add column if not exists boundary_points jsonb,
  add column if not exists boundary_geojson jsonb,
  add column if not exists declared_area_acres numeric(10, 3),
  add column if not exists calculated_area_acres numeric(10, 3),
  add column if not exists calculated_area_guntas numeric(10, 2),
  add column if not exists ownership_details text,
  add column if not exists additional_info text,
  add column if not exists supporting_documents jsonb not null default '[]'::jsonb,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_by_name text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists status_history jsonb not null default '[]'::jsonb,
  add column if not exists application_date timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_survey_applications_applicant_id
  on public.survey_applications (applicant_id, created_at desc);
create index if not exists idx_survey_applications_survey_number
  on public.survey_applications (survey_number);
create index if not exists idx_survey_applications_status
  on public.survey_applications (status);

drop trigger if exists trg_survey_applications_updated_at on public.survey_applications;
create trigger trg_survey_applications_updated_at
  before update on public.survey_applications
  for each row execute function public.landtech_set_updated_at();

create table if not exists public.application_boundary_revisions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.survey_applications(id) on delete cascade,
  revision_number integer not null,
  boundary_points jsonb not null,
  boundary_geojson jsonb not null,
  calculated_area_acres numeric(10, 3) not null,
  calculated_area_guntas numeric(10, 2) not null,
  admin_id uuid not null references auth.users(id) on delete restrict,
  admin_name text,
  revision_note text,
  created_at timestamptz not null default now(),
  unique (application_id, revision_number)
);

create index if not exists idx_boundary_revisions_app_id
  on public.application_boundary_revisions (application_id, revision_number desc);

create table if not exists public.application_notifications (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.survey_applications(id) on delete cascade,
  application_number text,
  recipient_user_id uuid references auth.users(id) on delete cascade,
  recipient_email text,
  title text not null,
  message text not null,
  decision text not null check (decision in ('approved', 'rejected', 'status_update', 'boundary_revision')),
  rejection_reason text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_notifications_recipient
  on public.application_notifications (recipient_user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. Enable Row Level Security (RLS) on ALL tables
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.land_parcels enable row level security;
alter table public.parcel_boundary_revisions enable row level security;
alter table public.survey_applications enable row level security;
alter table public.application_boundary_revisions enable row level security;
alter table public.application_notifications enable row level security;

-- PROFILES RLS
drop policy if exists "Users read own profile or admin reads all" on public.profiles;
create policy "Users read own profile or admin reads all"
  on public.profiles
  for select
  using (id = auth.uid() or public.is_landtech_admin());

drop policy if exists "Users insert own standard profile" on public.profiles;
create policy "Users insert own standard profile"
  on public.profiles
  for insert
  with check (id = auth.uid() and role = 'user');

drop policy if exists "Users update own profile (role guarded by trigger)" on public.profiles;
create policy "Users update own profile (role guarded by trigger)"
  on public.profiles
  for update
  using (id = auth.uid() or public.is_landtech_admin())
  with check (id = auth.uid() or public.is_landtech_admin());

-- LAND_PARCELS RLS
drop policy if exists "Public and authenticated read land parcels" on public.land_parcels;
create policy "Public and authenticated read land parcels"
  on public.land_parcels
  for select
  using (true);

drop policy if exists "Authenticated users register land parcels" on public.land_parcels;
create policy "Authenticated users register land parcels"
  on public.land_parcels
  for insert
  to authenticated
  with check (created_by = auth.uid() or public.is_landtech_admin());

drop policy if exists "Only admins update land parcels" on public.land_parcels;
create policy "Only admins update land parcels"
  on public.land_parcels
  for update
  to authenticated
  using (public.is_landtech_admin())
  with check (public.is_landtech_admin());

drop policy if exists "Only admins delete land parcels" on public.land_parcels;
create policy "Only admins delete land parcels"
  on public.land_parcels
  for delete
  to authenticated
  using (public.is_landtech_admin());

-- PARCEL_BOUNDARY_REVISIONS RLS (immutable archive)
drop policy if exists "Authenticated read parcel boundary revisions" on public.parcel_boundary_revisions;
create policy "Authenticated read parcel boundary revisions"
  on public.parcel_boundary_revisions
  for select
  to authenticated
  using (true);

drop policy if exists "Only admins archive parcel boundary revisions" on public.parcel_boundary_revisions;
create policy "Only admins archive parcel boundary revisions"
  on public.parcel_boundary_revisions
  for insert
  to authenticated
  with check (public.is_landtech_admin() and changed_by = auth.uid());

-- SURVEY_APPLICATIONS RLS
drop policy if exists "Applicants view own survey applications" on public.survey_applications;
create policy "Applicants view own survey applications"
  on public.survey_applications
  for select
  to authenticated
  using (applicant_id = auth.uid() or public.is_landtech_admin());

drop policy if exists "Applicants submit own survey applications" on public.survey_applications;
create policy "Applicants submit own survey applications"
  on public.survey_applications
  for insert
  to authenticated
  with check (applicant_id = auth.uid() and status = 'pending');

drop policy if exists "Only admins update survey application decisions" on public.survey_applications;
create policy "Only admins update survey application decisions"
  on public.survey_applications
  for update
  to authenticated
  using (public.is_landtech_admin())
  with check (public.is_landtech_admin());

drop policy if exists "Only admins delete survey applications" on public.survey_applications;
create policy "Only admins delete survey applications"
  on public.survey_applications
  for delete
  to authenticated
  using (public.is_landtech_admin());

-- APPLICATION_BOUNDARY_REVISIONS RLS (immutable admin revisions)
drop policy if exists "Read boundary revisions for owned or admin applications" on public.application_boundary_revisions;
create policy "Read boundary revisions for owned or admin applications"
  on public.application_boundary_revisions
  for select
  to authenticated
  using (
    public.is_landtech_admin()
    or exists (
      select 1 from public.survey_applications sa
      where sa.id = application_id and sa.applicant_id = auth.uid()
    )
  );

drop policy if exists "Only admins create boundary revisions" on public.application_boundary_revisions;
create policy "Only admins create boundary revisions"
  on public.application_boundary_revisions
  for insert
  to authenticated
  with check (public.is_landtech_admin() and admin_id = auth.uid());

-- APPLICATION_NOTIFICATIONS RLS
drop policy if exists "Users read own notifications" on public.application_notifications;
create policy "Users read own notifications"
  on public.application_notifications
  for select
  to authenticated
  using (recipient_user_id = auth.uid() or public.is_landtech_admin());

drop policy if exists "Users mark own notifications read" on public.application_notifications;
create policy "Users mark own notifications read"
  on public.application_notifications
  for update
  to authenticated
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

drop policy if exists "Only admins send application notifications" on public.application_notifications;
create policy "Only admins send application notifications"
  on public.application_notifications
  for insert
  to authenticated
  with check (public.is_landtech_admin());

-- ============================================================================
-- HOW TO GRANT ADMINISTRATOR ACCESS TO YOUR ACCOUNT (run once in SQL Editor):
--   update public.profiles
--   set role = 'admin'
--   where email = 'your-admin-email@example.com';
-- ============================================================================
