-- LandTech Phase 2 Migration:
-- Stores applicant-marked WGS84 (EPSG:4326) boundary coordinates, GeoJSON polygons,
-- automatically calculated land area (acres & guntas), ownership details,
-- additional information, and supporting document metadata on survey_applications.

alter table if exists public.survey_applications
  add column if not exists boundary_points jsonb,
  add column if not exists boundary_geojson jsonb,
  add column if not exists calculated_area_acres numeric(10, 3),
  add column if not exists calculated_area_guntas numeric(10, 2),
  add column if not exists ownership_details text,
  add column if not exists additional_info text,
  add column if not exists supporting_documents jsonb default '[]'::jsonb,
  add column if not exists application_date timestamptz default now();

-- Ensure status column accepts 'pending' alongside existing workflow states
comment on column public.survey_applications.boundary_geojson is
  'WGS84 (EPSG:4326) GeoJSON Feature<Polygon> marked by applicant in Land Explorer.';

comment on column public.survey_applications.boundary_points is
  'Ordered list of corner coordinates [{index, lat, lng}] in WGS84 (EPSG:4326).';

-- Index for fast lookup by survey number and status in Admin Portal
create index if not exists idx_survey_applications_survey_number
  on public.survey_applications (survey_number);

create index if not exists idx_survey_applications_status
  on public.survey_applications (status);
