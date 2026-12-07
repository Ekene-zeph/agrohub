-- Agrohub MVP: one farm manager per farm, workers added by name,
-- livestock, inputs (stock), and farm profile details.
-- Builds on 0001_initial_schema.sql.

-- ---------------------------------------------------------------------------
-- Farm profile: main crops and animals
-- ---------------------------------------------------------------------------
alter table public.farms add column if not exists main_crops text not null default '';
alter table public.farms add column if not exists main_animals text not null default '';

-- ---------------------------------------------------------------------------
-- Workers by name (no login)
-- ---------------------------------------------------------------------------
create table if not exists public.farm_workers (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_farm_workers_farm on public.farm_workers(farm_id, name);

-- Tasks are now assigned to a named worker; the login-based assignee is optional.
alter table public.tasks alter column assigned_to drop not null;
alter table public.tasks add column if not exists worker_id uuid null references public.farm_workers(id) on delete set null;
create index if not exists idx_tasks_worker on public.tasks(worker_id, due_on);

create or replace function public.validate_task_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_farm uuid;
  v_assignee_farm uuid;
  v_worker_farm uuid;
  v_cycle_field uuid;
begin
  select farm_id into v_field_farm from public.fields where id = new.field_id;
  if v_field_farm is null or v_field_farm <> new.farm_id then
    raise exception 'Field does not belong to this farm';
  end if;

  if new.assigned_to is not null then
    select farm_id into v_assignee_farm from public.profiles where id = new.assigned_to;
    if v_assignee_farm is null or v_assignee_farm <> new.farm_id then
      raise exception 'Assignee does not belong to this farm';
    end if;
  end if;

  if new.worker_id is not null then
    select farm_id into v_worker_farm from public.farm_workers where id = new.worker_id;
    if v_worker_farm is null or v_worker_farm <> new.farm_id then
      raise exception 'Worker does not belong to this farm';
    end if;
  end if;

  if new.crop_cycle_id is not null then
    select field_id into v_cycle_field from public.crop_cycles where id = new.crop_cycle_id;
    if v_cycle_field is null or v_cycle_field <> new.field_id then
      raise exception 'Crop cycle does not belong to the selected field';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.status_updated_at = now();
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Livestock
-- ---------------------------------------------------------------------------
create table if not exists public.animals (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  tag text not null check (char_length(trim(tag)) > 0),
  kind text not null check (kind in ('cattle', 'goat', 'sheep', 'pig', 'poultry', 'other')),
  name text not null default '',
  vaccine_name text not null default '',
  next_vaccination_on date null,
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (farm_id, tag)
);
create index if not exists idx_animals_farm on public.animals(farm_id, next_vaccination_on);

create table if not exists public.animal_logs (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  animal_id uuid null references public.animals(id) on delete set null,
  product text not null check (product in ('milk', 'eggs')),
  quantity numeric(12, 2) not null check (quantity > 0),
  logged_on date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_animal_logs_farm on public.animal_logs(farm_id, logged_on desc);

-- ---------------------------------------------------------------------------
-- Inputs (fertiliser, feed, fuel...) and stock movements
-- ---------------------------------------------------------------------------
create table if not exists public.inputs (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  kind text not null check (kind in ('fertiliser', 'feed', 'fuel', 'seed', 'chemical', 'other')),
  unit text not null check (char_length(trim(unit)) > 0),
  low_stock_level numeric(12, 2) not null default 0 check (low_stock_level >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_inputs_farm on public.inputs(farm_id, name);

create table if not exists public.input_movements (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  input_id uuid not null references public.inputs(id) on delete cascade,
  quantity numeric(12, 2) not null check (quantity <> 0),
  happened_on date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_input_movements_input on public.input_movements(input_id, happened_on desc);

-- Child rows must point at a parent on the same farm.
create or replace function public.validate_same_farm_child()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_farm uuid;
begin
  if tg_table_name = 'animal_logs' and new.animal_id is not null then
    select farm_id into v_parent_farm from public.animals where id = new.animal_id;
  elsif tg_table_name = 'input_movements' then
    select farm_id into v_parent_farm from public.inputs where id = new.input_id;
  else
    return new;
  end if;
  if v_parent_farm is null or v_parent_farm <> new.farm_id then
    raise exception 'Record does not belong to this farm';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_animal_logs_same_farm on public.animal_logs;
create trigger trg_animal_logs_same_farm before insert or update on public.animal_logs
  for each row execute function public.validate_same_farm_child();
drop trigger if exists trg_input_movements_same_farm on public.input_movements;
create trigger trg_input_movements_same_farm before insert or update on public.input_movements
  for each row execute function public.validate_same_farm_child();

-- updated_at triggers
drop trigger if exists trg_farm_workers_updated_at on public.farm_workers;
create trigger trg_farm_workers_updated_at before update on public.farm_workers for each row execute function public.set_updated_at();
drop trigger if exists trg_animals_updated_at on public.animals;
create trigger trg_animals_updated_at before update on public.animals for each row execute function public.set_updated_at();
drop trigger if exists trg_animal_logs_updated_at on public.animal_logs;
create trigger trg_animal_logs_updated_at before update on public.animal_logs for each row execute function public.set_updated_at();
drop trigger if exists trg_inputs_updated_at on public.inputs;
create trigger trg_inputs_updated_at before update on public.inputs for each row execute function public.set_updated_at();
drop trigger if exists trg_input_movements_updated_at on public.input_movements;
create trigger trg_input_movements_updated_at before update on public.input_movements for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: only the farm's active manager (owner) can read or write these tables.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['farm_workers', 'animals', 'animal_logs', 'inputs', 'input_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.is_active_owner() and farm_id = public.current_user_farm_id())
         with check (public.is_active_owner() and farm_id = public.current_user_farm_id())',
      t || '_owner_all', t
    );
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- The manager can delete tasks (e.g. assigned by mistake).
drop policy if exists "tasks_delete" on public.tasks;
create policy "tasks_delete" on public.tasks
  for delete to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );
