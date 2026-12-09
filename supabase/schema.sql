-- Schema para Gestão de Inventário de Máquinas com Defeito (Sintryo)
-- Execute este script no SQL Editor do seu projeto Supabase

create extension if not exists "pgcrypto";

create table if not exists public.defective_machines (
  id uuid primary key default gen_random_uuid(),
  asset_tag text unique not null,
  name text not null,
  category text not null,
  sector text not null,
  defect_summary text not null,
  defect_details text,
  severity text not null,
  status text not null,
  downtime_hours numeric not null default 0,
  estimated_cost numeric not null default 0,
  reported_by text not null default 'inventario@sintryo.com',
  reported_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- Constraints de integridade, limites de tamanho, enums e valores não negativos
-- (Idempotente para funcionar tanto em criação nova quanto em migração)
-- ============================================================================
alter table public.defective_machines
  drop constraint if exists defective_machines_asset_tag_check,
  drop constraint if exists defective_machines_name_check,
  drop constraint if exists defective_machines_category_check,
  drop constraint if exists defective_machines_sector_check,
  drop constraint if exists defective_machines_defect_summary_check,
  drop constraint if exists defective_machines_defect_details_check,
  drop constraint if exists defective_machines_severity_check,
  drop constraint if exists defective_machines_status_check,
  drop constraint if exists defective_machines_downtime_hours_check,
  drop constraint if exists defective_machines_estimated_cost_check,
  drop constraint if exists defective_machines_reported_by_check;

alter table public.defective_machines
  add constraint defective_machines_asset_tag_check
    check (asset_tag ~ '^[A-Z0-9-]{2,24}$'),
  add constraint defective_machines_name_check
    check (char_length(btrim(name)) between 2 and 120 and name !~ '[<>]'),
  add constraint defective_machines_category_check
    check (char_length(btrim(category)) between 2 and 60 and category !~ '[<>]'),
  add constraint defective_machines_sector_check
    check (char_length(btrim(sector)) between 2 and 100 and sector !~ '[<>]'),
  add constraint defective_machines_defect_summary_check
    check (char_length(btrim(defect_summary)) between 3 and 200 and defect_summary !~ '[<>]'),
  add constraint defective_machines_defect_details_check
    check (
      defect_details is null
      or (char_length(defect_details) <= 2000 and defect_details !~ '[<>]')
    ),
  add constraint defective_machines_severity_check
    check (severity in ('critica', 'alta', 'media', 'baixa')),
  add constraint defective_machines_status_check
    check (status in ('em_triagem', 'aguardando_peca', 'em_reparo', 'condenada')),
  add constraint defective_machines_downtime_hours_check
    check (downtime_hours >= 0 and downtime_hours <= 100000),
  add constraint defective_machines_estimated_cost_check
    check (estimated_cost >= 0 and estimated_cost <= 100000000),
  add constraint defective_machines_reported_by_check
    check (
      char_length(reported_by) between 5 and 254
      and lower(reported_by) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
    );

-- ============================================================================
-- Row Level Security (RLS) estritamente habilitado e forçado + Least Privilege
-- ============================================================================
alter table public.defective_machines enable row level security;
alter table public.defective_machines force row level security;

revoke all on table public.defective_machines from anon, public;
revoke all on all sequences in schema public from anon, public;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on table public.defective_machines to authenticated;
grant all on table public.defective_machines to service_role;

-- Remove políticas antigas/permissivas caso existam
drop policy if exists "Authenticated users can select defective_machines" on public.defective_machines;
drop policy if exists "Authenticated users can insert defective_machines" on public.defective_machines;
drop policy if exists "Authenticated users can update defective_machines" on public.defective_machines;
drop policy if exists "Authenticated users can delete defective_machines" on public.defective_machines;
drop policy if exists "Sintryo authenticated users can select defective_machines" on public.defective_machines;
drop policy if exists "Sintryo users can insert own defective_machines" on public.defective_machines;
drop policy if exists "Sintryo users can update own defective_machines" on public.defective_machines;
drop policy if exists "Sintryo users can delete own defective_machines" on public.defective_machines;

-- SELECT: apenas usuários autenticados com e-mail corporativo @sintryo.com válido
create policy "Sintryo authenticated users can select defective_machines"
  on public.defective_machines
  for select
  to authenticated
  using (
    lower(coalesce(auth.jwt()->>'email', '')) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
  );

-- INSERT: apenas usuários @sintryo.com, e reported_by deve corresponder ao e-mail do JWT
create policy "Sintryo users can insert own defective_machines"
  on public.defective_machines
  for insert
  to authenticated
  with check (
    lower(coalesce(auth.jwt()->>'email', '')) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
    and lower(reported_by) = lower(auth.jwt()->>'email')
  );

-- UPDATE: apenas o autor (reported_by = JWT email) com domínio @sintryo.com pode atualizar
create policy "Sintryo users can update own defective_machines"
  on public.defective_machines
  for update
  to authenticated
  using (
    lower(coalesce(auth.jwt()->>'email', '')) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
    and lower(reported_by) = lower(auth.jwt()->>'email')
  )
  with check (
    lower(coalesce(auth.jwt()->>'email', '')) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
    and lower(reported_by) = lower(auth.jwt()->>'email')
  );

-- DELETE: apenas o autor (reported_by = JWT email) com domínio @sintryo.com pode excluir
create policy "Sintryo users can delete own defective_machines"
  on public.defective_machines
  for delete
  to authenticated
  using (
    lower(coalesce(auth.jwt()->>'email', '')) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@sintryo\.com$'
    and lower(reported_by) = lower(auth.jwt()->>'email')
  );

-- ============================================================================
-- Triggers server-side: updated_at e enforcement de reported_by pelo JWT
-- ============================================================================
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.enforce_reported_by()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  jwt_email text;
begin
  jwt_email := nullif(btrim(coalesce(auth.jwt()->>'email', '')), '');

  if tg_op = 'INSERT' then
    if jwt_email is not null then
      new.reported_by := lower(jwt_email);
    else
      new.reported_by := lower(btrim(new.reported_by));
    end if;
  elsif tg_op = 'UPDATE' then
    -- Impede alteração de propriedade do registro via UPDATE
    new.reported_by := old.reported_by;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_updated_at() from anon, public;
revoke all on function public.enforce_reported_by() from anon, public;
grant execute on function public.handle_updated_at() to authenticated, service_role;
grant execute on function public.enforce_reported_by() to authenticated, service_role;

drop trigger if exists set_updated_at on public.defective_machines;
create trigger set_updated_at
  before update on public.defective_machines
  for each row
  execute function public.handle_updated_at();

drop trigger if exists set_reported_by on public.defective_machines;
create trigger set_reported_by
  before insert or update on public.defective_machines
  for each row
  execute function public.enforce_reported_by();

-- ============================================================================
-- A09 Audit Trail: trilha de auditoria imutável para mutações diretas no DB
-- ============================================================================
create table if not exists public.defective_machines_audit (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null,
  asset_tag text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor_email text not null,
  actor_role text not null,
  old_data jsonb,
  new_data jsonb,
  occurred_at timestamptz not null default now()
);

alter table public.defective_machines_audit enable row level security;
alter table public.defective_machines_audit force row level security;

revoke all on table public.defective_machines_audit from anon, public, authenticated;
grant select on table public.defective_machines_audit to service_role;

create or replace function public.log_defective_machines_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_email text;
  v_actor_role text;
begin
  v_actor_email := coalesce(nullif(btrim(auth.jwt()->>'email'), ''), current_user);
  v_actor_role := coalesce(nullif(btrim(auth.jwt()->>'role'), ''), current_user);

  if tg_op = 'INSERT' then
    insert into public.defective_machines_audit (
      machine_id, asset_tag, action, actor_email, actor_role, old_data, new_data
    ) values (
      new.id, new.asset_tag, 'INSERT', v_actor_email, v_actor_role, null, to_jsonb(new)
    );
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.defective_machines_audit (
      machine_id, asset_tag, action, actor_email, actor_role, old_data, new_data
    ) values (
      new.id, new.asset_tag, 'UPDATE', v_actor_email, v_actor_role, to_jsonb(old), to_jsonb(new)
    );
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.defective_machines_audit (
      machine_id, asset_tag, action, actor_email, actor_role, old_data, new_data
    ) values (
      old.id, old.asset_tag, 'DELETE', v_actor_email, v_actor_role, to_jsonb(old), null
    );
    return old;
  end if;

  return null;
end;
$$;

revoke all on function public.log_defective_machines_audit() from anon, public, authenticated;

drop trigger if exists audit_defective_machines on public.defective_machines;
create trigger audit_defective_machines
  after insert or update or delete on public.defective_machines
  for each row
  execute function public.log_defective_machines_audit();


-- Bucket privado de Storage para arquivos das máquinas (fotos, laudos PDF, logs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'machine-files',
  'machine-files',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'application/json']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'application/json'];

drop policy if exists "Sintryo authenticated select machine-files" on storage.objects;
create policy "Sintryo authenticated select machine-files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'machine-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@sintryo.com'
  );

drop policy if exists "Sintryo authenticated insert machine-files" on storage.objects;
create policy "Sintryo authenticated insert machine-files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'machine-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@sintryo.com'
  );

drop policy if exists "Sintryo authenticated delete machine-files" on storage.objects;
create policy "Sintryo authenticated delete machine-files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'machine-files'
    and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@sintryo.com'
  );
