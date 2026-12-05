-- LandTech Phase 4 Migration:
-- Admin Survey Application Review, Open in Explorer, Immutable Boundary Revisions,
-- Mandatory Rejection Reasons, 7-State Status History, Notifications, and RLS.

-- 1. Extend survey_applications with review metadata, rejection reason, and status history
alter table if exists public.survey_applications
  add column if not exists applicant_email text,
  add column if not exists declared_area_acres numeric(10, 3),
  add column if not exists reviewed_by uuid references auth.users(id),
  add column if not exists reviewed_by_name text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists status_history jsonb not null default '[]'::jsonb;

-- 2. Immutable administrator boundary revisions (never overwrites applicant submission)
create table if not exists public.application_boundary_revisions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.survey_applications(id) on delete cascade,
  revision_number integer not null,
  boundary_points jsonb not null,
  boundary_geojson jsonb not null,
  calculated_area_acres numeric(10, 3) not null,
  calculated_area_guntas numeric(10, 2) not null,
  admin_id uuid not null references auth.users(id),
  admin_name text,
  revision_note text,
  created_at timestamptz not null default now(),
  unique (application_id, revision_number)
);

create index if not exists idx_boundary_revisions_app_id
  on public.application_boundary_revisions (application_id, revision_number desc);

-- 3. Applicant notifications for approvals, rejections (with reason), and status updates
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

-- 4. Helper function to verify administrator role safely in RLS policies
create or replace function public.is_landtech_admin()
returns boolean
language sql
stable
security definer
as $$
  select
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or coalesce((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin', false)
    or exists (
      select 1
      from public.user_profiles up
      where up.id = auth.uid()
        and up.role = 'admin'
    );
$$;

-- 5. Enable Row Level Security (RLS)
alter table if exists public.survey_applications enable row level security;
alter table if exists public.application_boundary_revisions enable row level security;
alter table if exists public.application_notifications enable row level security;

-- Survey Applications RLS:
-- Applicants can view and insert their own applications; Admins can view and review all applications.
drop policy if exists "Applicants view own survey applications" on public.survey_applications;
create policy "Applicants view own survey applications"
  on public.survey_applications
  for select
  using (applicant_id = auth.uid() or public.is_landtech_admin());

drop policy if exists "Applicants submit own survey applications" on public.survey_applications;
create policy "Applicants submit own survey applications"
  on public.survey_applications
  for insert
  with check (applicant_id = auth.uid());

drop policy if exists "Only admins update survey application decisions" on public.survey_applications;
create policy "Only admins update survey application decisions"
  on public.survey_applications
  for update
  using (public.is_landtech_admin())
  with check (public.is_landtech_admin());

-- Boundary Revisions RLS:
-- Applicants can read revisions for their own applications; ONLY admins can insert new revisions.
drop policy if exists "Read boundary revisions for owned or admin applications" on public.application_boundary_revisions;
create policy "Read boundary revisions for owned or admin applications"
  on public.application_boundary_revisions
  for select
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
  with check (public.is_landtech_admin() and admin_id = auth.uid());

-- Notifications RLS:
-- Applicants can read and mark read their own notifications; ONLY admins can create notifications.
drop policy if exists "Users read own notifications" on public.application_notifications;
create policy "Users read own notifications"
  on public.application_notifications
  for select
  using (recipient_user_id = auth.uid() or public.is_landtech_admin());

drop policy if exists "Users mark own notifications read" on public.application_notifications;
create policy "Users mark own notifications read"
  on public.application_notifications
  for update
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

drop policy if exists "Only admins send application notifications" on public.application_notifications;
create policy "Only admins send application notifications"
  on public.application_notifications
  for insert
  with check (public.is_landtech_admin());
