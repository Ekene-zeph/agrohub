-- FarmWise MVP Initial Schema for Supabase (PostgreSQL + RLS)
-- Every table has UUID id, created_at, and updated_at (UTC).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Utility trigger for updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  farm_id uuid null,
  name text not null check (char_length(trim(name)) > 0),
  phone text not null unique check (char_length(trim(phone)) >= 7),
  role text not null check (role in ('owner', 'worker', 'admin')),
  active boolean not null default true,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.farms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (char_length(trim(name)) > 0),
  location text not null check (char_length(trim(location)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  drop constraint if exists profiles_farm_id_fkey;
alter table public.profiles
  add constraint profiles_farm_id_fkey
  foreign key (farm_id) references public.farms(id) on delete set null;

create table if not exists public.fields (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  size_hectares numeric(10, 2) not null check (size_hectares > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crop_cycles (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields(id) on delete restrict,
  crop_name text not null check (char_length(trim(crop_name)) > 0),
  planted_on date not null,
  expected_harvest_on date null check (expected_harvest_on is null or expected_harvest_on >= planted_on),
  harvested_on date null check (harvested_on is null or harvested_on >= planted_on),
  yield_kg numeric(12, 2) null check (yield_kg is null or yield_kg > 0),
  status text not null default 'planned' check (status in ('planned', 'growing', 'harvested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  field_id uuid not null references public.fields(id) on delete restrict,
  crop_cycle_id uuid null references public.crop_cycles(id) on delete set null,
  assigned_to uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  due_on date not null,
  status text not null default 'todo' check (status in ('todo', 'done', 'problem')),
  status_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields(id) on delete restrict,
  crop_cycle_id uuid null references public.crop_cycles(id) on delete set null,
  task_id uuid null references public.tasks(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  type text not null check (type in ('planting', 'treatment', 'irrigation', 'harvest', 'note', 'problem')),
  note text not null default '',
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  field_id uuid null references public.fields(id) on delete restrict,
  crop_cycle_id uuid null references public.crop_cycles(id) on delete set null,
  type text not null check (type in ('income', 'expense')),
  category text not null check (char_length(trim(category)) > 0),
  amount_kobo bigint not null check (amount_kobo > 0),
  happened_on date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for common mobile queries
create index if not exists idx_profiles_farm_id on public.profiles(farm_id);
create index if not exists idx_fields_farm_id on public.fields(farm_id);
create index if not exists idx_crop_cycles_field_id on public.crop_cycles(field_id);
create index if not exists idx_tasks_farm_status on public.tasks(farm_id, status, due_on);
create index if not exists idx_tasks_assigned_to on public.tasks(assigned_to, due_on);
create index if not exists idx_activity_logs_field_id on public.activity_logs(field_id, happened_at desc);
create index if not exists idx_activity_logs_task_id on public.activity_logs(task_id);
create index if not exists idx_transactions_farm_date on public.transactions(farm_id, happened_on desc);
create index if not exists idx_transactions_field_id on public.transactions(field_id);

-- updated_at triggers
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

drop trigger if exists trg_farms_updated_at on public.farms;
create trigger trg_farms_updated_at before update on public.farms for each row execute function public.set_updated_at();

drop trigger if exists trg_fields_updated_at on public.fields;
create trigger trg_fields_updated_at before update on public.fields for each row execute function public.set_updated_at();

drop trigger if exists trg_crop_cycles_updated_at on public.crop_cycles;
create trigger trg_crop_cycles_updated_at before update on public.crop_cycles for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks for each row execute function public.set_updated_at();

drop trigger if exists trg_activity_logs_updated_at on public.activity_logs;
create trigger trg_activity_logs_updated_at before update on public.activity_logs for each row execute function public.set_updated_at();

drop trigger if exists trg_transactions_updated_at on public.transactions;
create trigger trg_transactions_updated_at before update on public.transactions for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Security helper functions (read active user's role & farm safely)
-- ---------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles
  where id = auth.uid() and active = true
  limit 1;
$$;

create or replace function public.current_user_farm_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select farm_id from public.profiles
  where id = auth.uid() and active = true
  limit 1;
$$;

create or replace function public.is_active_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'owner', false);
$$;

create or replace function public.is_active_worker()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'worker', false);
$$;

create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

-- ---------------------------------------------------------------------------
-- Integrity & permission triggers
-- ---------------------------------------------------------------------------

-- Auto-create owner profile on public self-registration
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_phone text;
begin
  if coalesce(new.raw_user_meta_data->>'skip_profile_trigger', 'false') = 'true' then
    return new;
  end if;

  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Farm Owner');
  v_phone := coalesce(nullif(trim(new.raw_user_meta_data->>'phone'), ''), new.phone, new.email);

  insert into public.profiles (id, farm_id, name, phone, role, active, must_change_password)
  values (new.id, null, v_name, v_phone, 'owner', true, false)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Enforce cross-table farm consistency and worker column restriction on tasks
create or replace function public.validate_task_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_farm uuid;
  v_assignee_farm uuid;
  v_assignee_active boolean;
  v_cycle_field uuid;
begin
  select farm_id into v_field_farm from public.fields where id = new.field_id;
  if v_field_farm is null or v_field_farm <> new.farm_id then
    raise exception 'Field does not belong to this farm';
  end if;

  select farm_id, active into v_assignee_farm, v_assignee_active
  from public.profiles where id = new.assigned_to;

  if v_assignee_farm is null or v_assignee_farm <> new.farm_id then
    raise exception 'Assignee does not belong to this farm';
  end if;

  if tg_op = 'INSERT' and not coalesce(v_assignee_active, false) then
    raise exception 'Cannot assign a task to an inactive user';
  end if;

  if new.crop_cycle_id is not null then
    select field_id into v_cycle_field from public.crop_cycles where id = new.crop_cycle_id;
    if v_cycle_field is null or v_cycle_field <> new.field_id then
      raise exception 'Crop cycle does not belong to the selected field';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    -- Workers may ONLY update task status
    if public.is_active_worker() then
      if new.farm_id is distinct from old.farm_id
        or new.field_id is distinct from old.field_id
        or new.crop_cycle_id is distinct from old.crop_cycle_id
        or new.assigned_to is distinct from old.assigned_to
        or new.title is distinct from old.title
        or new.description is distinct from old.description
        or new.due_on is distinct from old.due_on then
        raise exception 'Workers can only update task status' using errcode = '42501';
      end if;
    end if;

    if new.status is distinct from old.status then
      new.status_updated_at = now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_task_write on public.tasks;
create trigger trg_validate_task_write
  before insert or update on public.tasks
  for each row execute function public.validate_task_write();

-- Enforce cross-table farm consistency on activity_logs
create or replace function public.validate_activity_log_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_farm uuid;
  v_cycle_field uuid;
  v_task_field uuid;
  v_task_assignee uuid;
begin
  select farm_id into v_field_farm from public.fields where id = new.field_id;
  if v_field_farm is null then
    raise exception 'Invalid field';
  end if;

  if new.crop_cycle_id is not null then
    select field_id into v_cycle_field from public.crop_cycles where id = new.crop_cycle_id;
    if v_cycle_field is null or v_cycle_field <> new.field_id then
      raise exception 'Crop cycle does not belong to this field';
    end if;
  end if;

  if new.task_id is not null then
    select field_id, assigned_to into v_task_field, v_task_assignee
    from public.tasks where id = new.task_id;
    if v_task_field is null or v_task_field <> new.field_id then
      raise exception 'Task does not belong to this field';
    end if;
    if public.is_active_worker() and v_task_assignee <> auth.uid() then
      raise exception 'Workers can only log activity on their own tasks' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_activity_log_write on public.activity_logs;
create trigger trg_validate_activity_log_write
  before insert or update on public.activity_logs
  for each row execute function public.validate_activity_log_write();

-- Enforce cross-table farm consistency on transactions
create or replace function public.validate_transaction_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_farm uuid;
  v_cycle_field uuid;
begin
  if new.field_id is not null then
    select farm_id into v_field_farm from public.fields where id = new.field_id;
    if v_field_farm is null or v_field_farm <> new.farm_id then
      raise exception 'Field does not belong to this farm';
    end if;
  end if;

  if new.crop_cycle_id is not null then
    select field_id into v_cycle_field from public.crop_cycles where id = new.crop_cycle_id;
    if v_cycle_field is null then
      raise exception 'Invalid crop cycle';
    end if;
    if new.field_id is not null and v_cycle_field <> new.field_id then
      raise exception 'Crop cycle does not belong to this field';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_transaction_write on public.transactions;
create trigger trg_validate_transaction_write
  before insert or update on public.transactions
  for each row execute function public.validate_transaction_write();

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.fields enable row level security;
alter table public.crop_cycles enable row level security;
alter table public.tasks enable row level security;
alter table public.activity_logs enable row level security;
alter table public.transactions enable row level security;

-- PROFILES
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (
    id = (select auth.uid())
    or (public.is_active_owner() and farm_id = public.current_user_farm_id())
    or public.is_active_admin()
  );

-- FARMS
drop policy if exists "farms_select" on public.farms;
create policy "farms_select" on public.farms
  for select to authenticated using (
    (public.is_active_owner() or public.is_active_worker())
    and id = public.current_user_farm_id()
  );

drop policy if exists "farms_update" on public.farms;
create policy "farms_update" on public.farms
  for update to authenticated using (
    public.is_active_owner()
    and id = public.current_user_farm_id()
    and owner_id = (select auth.uid())
  )
  with check (
    public.is_active_owner()
    and id = public.current_user_farm_id()
    and owner_id = (select auth.uid())
  );

-- FIELDS
drop policy if exists "fields_select" on public.fields;
create policy "fields_select" on public.fields
  for select to authenticated using (
    (public.is_active_owner() or public.is_active_worker())
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "fields_insert" on public.fields;
create policy "fields_insert" on public.fields
  for insert to authenticated with check (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "fields_update" on public.fields;
create policy "fields_update" on public.fields
  for update to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  )
  with check (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "fields_delete" on public.fields;
create policy "fields_delete" on public.fields
  for delete to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

-- CROP CYCLES
drop policy if exists "crop_cycles_select" on public.crop_cycles;
create policy "crop_cycles_select" on public.crop_cycles
  for select to authenticated using (
    (public.is_active_owner() or public.is_active_worker())
    and exists (
      select 1 from public.fields f
      where f.id = crop_cycles.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  );

drop policy if exists "crop_cycles_insert" on public.crop_cycles;
create policy "crop_cycles_insert" on public.crop_cycles
  for insert to authenticated with check (
    public.is_active_owner()
    and exists (
      select 1 from public.fields f
      where f.id = crop_cycles.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  );

drop policy if exists "crop_cycles_update" on public.crop_cycles;
create policy "crop_cycles_update" on public.crop_cycles
  for update to authenticated using (
    public.is_active_owner()
    and exists (
      select 1 from public.fields f
      where f.id = crop_cycles.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  )
  with check (
    public.is_active_owner()
    and exists (
      select 1 from public.fields f
      where f.id = crop_cycles.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  );

-- TASKS (Workers see ONLY assigned tasks; Owners see/manage all farm tasks)
drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks
  for select to authenticated using (
    (
      public.is_active_owner()
      and farm_id = public.current_user_farm_id()
    )
    or (
      public.is_active_worker()
      and farm_id = public.current_user_farm_id()
      and assigned_to = (select auth.uid())
    )
  );

drop policy if exists "tasks_insert" on public.tasks;
create policy "tasks_insert" on public.tasks
  for insert to authenticated with check (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks
  for update to authenticated using (
    (
      public.is_active_owner()
      and farm_id = public.current_user_farm_id()
    )
    or (
      public.is_active_worker()
      and farm_id = public.current_user_farm_id()
      and assigned_to = (select auth.uid())
    )
  )
  with check (
    (
      public.is_active_owner()
      and farm_id = public.current_user_farm_id()
    )
    or (
      public.is_active_worker()
      and farm_id = public.current_user_farm_id()
      and assigned_to = (select auth.uid())
    )
  );

-- ACTIVITY LOGS
drop policy if exists "activity_logs_select" on public.activity_logs;
create policy "activity_logs_select" on public.activity_logs
  for select to authenticated using (
    (public.is_active_owner() or public.is_active_worker())
    and exists (
      select 1 from public.fields f
      where f.id = activity_logs.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  );

drop policy if exists "activity_logs_insert" on public.activity_logs;
create policy "activity_logs_insert" on public.activity_logs
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (public.is_active_owner() or public.is_active_worker())
    and exists (
      select 1 from public.fields f
      where f.id = activity_logs.field_id
        and f.farm_id = public.current_user_farm_id()
    )
  );

-- TRANSACTIONS (Owner ONLY — Workers and Admins are denied)
drop policy if exists "transactions_select" on public.transactions;
create policy "transactions_select" on public.transactions
  for select to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "transactions_insert" on public.transactions;
create policy "transactions_insert" on public.transactions
  for insert to authenticated with check (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "transactions_update" on public.transactions;
create policy "transactions_update" on public.transactions
  for update to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  )
  with check (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

drop policy if exists "transactions_delete" on public.transactions;
create policy "transactions_delete" on public.transactions
  for delete to authenticated using (
    public.is_active_owner()
    and farm_id = public.current_user_farm_id()
  );

-- ---------------------------------------------------------------------------
-- RPC Functions
-- ---------------------------------------------------------------------------

-- Atomic farm creation for an owner who does not yet have a farm
create or replace function public.create_farm_for_owner(
  p_name text,
  p_location text
)
returns public.farms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_farm public.farms;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.active or v_profile.role <> 'owner' then
    raise exception 'Only active owners can create a farm' using errcode = '42501';
  end if;

  if v_profile.farm_id is not null then
    raise exception 'Owner already belongs to a farm' using errcode = '23505';
  end if;

  insert into public.farms (owner_id, name, location)
  values (v_uid, trim(p_name), trim(p_location))
  returning * into v_farm;

  update public.profiles
  set farm_id = v_farm.id
  where id = v_uid;

  return v_farm;
end;
$$;

-- Clear must_change_password flag after user updates password via Supabase Auth
create or replace function public.complete_password_change()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.profiles
  set must_change_password = false
  where id = auth.uid() and active = true;
end;
$$;

-- Field production & profit report (Owner ONLY)
create or replace function public.get_field_reports(
  p_from date default null,
  p_to date default null
)
returns table (
  field_id uuid,
  field_name text,
  size_hectares numeric,
  yield_kg numeric,
  income_kobo bigint,
  expense_kobo bigint,
  profit_kobo bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_farm_id uuid;
begin
  if not public.is_active_owner() then
    raise exception 'Forbidden: owner role required for reports' using errcode = '42501';
  end if;

  v_farm_id := public.current_user_farm_id();
  if v_farm_id is null then
    return;
  end if;

  return query
  with field_yields as (
    select
      cc.field_id,
      coalesce(sum(cc.yield_kg), 0)::numeric as total_yield_kg
    from public.crop_cycles cc
    join public.fields f on f.id = cc.field_id
    where f.farm_id = v_farm_id
      and cc.yield_kg is not null
      and (p_from is null or coalesce(cc.harvested_on, cc.planted_on) >= p_from)
      and (p_to is null or coalesce(cc.harvested_on, cc.planted_on) <= p_to)
    group by cc.field_id
  ),
  field_tx as (
    select
      t.field_id,
      coalesce(sum(case when t.type = 'income' then t.amount_kobo else 0 end), 0)::bigint as total_income_kobo,
      coalesce(sum(case when t.type = 'expense' then t.amount_kobo else 0 end), 0)::bigint as total_expense_kobo
    from public.transactions t
    where t.farm_id = v_farm_id
      and (p_from is null or t.happened_on >= p_from)
      and (p_to is null or t.happened_on <= p_to)
    group by t.field_id
  ),
  per_field as (
    select
      f.id as field_id,
      f.name as field_name,
      f.size_hectares,
      coalesce(fy.total_yield_kg, 0)::numeric as yield_kg,
      coalesce(ft.total_income_kobo, 0)::bigint as income_kobo,
      coalesce(ft.total_expense_kobo, 0)::bigint as expense_kobo,
      (coalesce(ft.total_income_kobo, 0) - coalesce(ft.total_expense_kobo, 0))::bigint as profit_kobo,
      0 as sort_order
    from public.fields f
    left join field_yields fy on fy.field_id = f.id
    left join field_tx ft on ft.field_id = f.id
    where f.farm_id = v_farm_id
  ),
  general_row as (
    select
      null::uuid as field_id,
      'General'::text as field_name,
      null::numeric as size_hectares,
      0::numeric as yield_kg,
      coalesce(ft.total_income_kobo, 0)::bigint as income_kobo,
      coalesce(ft.total_expense_kobo, 0)::bigint as expense_kobo,
      (coalesce(ft.total_income_kobo, 0) - coalesce(ft.total_expense_kobo, 0))::bigint as profit_kobo,
      1 as sort_order
    from field_tx ft
    where ft.field_id is null
  )
  select
    combined.field_id,
    combined.field_name,
    combined.size_hectares,
    combined.yield_kg,
    combined.income_kobo,
    combined.expense_kobo,
    combined.profit_kobo
  from (
    select * from per_field
    union all
    select * from general_row
  ) combined
  order by combined.sort_order asc, combined.field_name asc;
end;
$$;

grant execute on function public.create_farm_for_owner(text, text) to authenticated;
grant execute on function public.complete_password_change() to authenticated;
grant execute on function public.get_field_reports(date, date) to authenticated;
