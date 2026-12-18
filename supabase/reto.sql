-- ============================================================
--  Al día · Pestaña "Reto" (hábitos en pareja, duelo, peso)
--  Copia TODO este archivo y pégalo en Supabase → SQL Editor → Run
--  No toca las tablas que ya existen. Se puede ejecutar más de una vez.
-- ============================================================

-- Perfil de cada persona y qué deja ver a su pareja
create table if not exists public.profiles (
  user_id         uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 20),
  emoji           text not null default '🦊',
  color           text not null default '#6b5cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  share_weight    text not null default 'pct'  check (share_weight   in ('none', 'pct', 'full')),
  share_measures  text not null default 'none' check (share_measures in ('none', 'pct', 'full')),
  share_workouts  boolean not null default true,
  created_at      timestamptz not null default now()
);

-- Pareja: user_a crea el código, user_b se une con él
create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,
  user_a      uuid not null unique references auth.users(id) on delete cascade,
  user_b      uuid unique references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Hábitos
create table if not exists public.habits (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name            text not null,
  icon            text not null default '✨',
  color           text not null default '#6b5cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  kind            text not null check (kind in ('check', 'amount', 'limit')),
  target          numeric not null default 1 check (target >= 0),
  unit            text not null default '',
  step            numeric not null default 1 check (step > 0),
  times_per_week  int check (times_per_week between 1 and 7),  -- vacío = todos los días
  auto_workout    boolean not null default false,              -- se marca solo al apuntar un entreno
  private         boolean not null default false,              -- la pareja no lo ve y no cuenta en el duelo
  position        int not null default 0,
  start_date      date not null default current_date,
  archived_on     date,
  created_at      timestamptz not null default now()
);

-- Lo conseguido cada día (guarda el objetivo de ese día, por si luego cambia)
create table if not exists public.habit_logs (
  habit_id  uuid not null references public.habits(id) on delete cascade,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date      date not null,
  value     numeric not null check (value >= 0),
  target    numeric not null default 1,
  primary key (habit_id, date)
);
create index if not exists habit_logs_user_date on public.habit_logs (user_id, date);

-- Entrenos
create table if not exists public.workouts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date        date not null default current_date,
  type        text not null,
  minutes     int not null check (minutes between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists workouts_user_date on public.workouts (user_id, date);

-- Peso, medidas y objetivo: SIEMPRE privados. La pareja solo los ve a través de partner_body()
create table if not exists public.body_logs (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date     date not null,
  weight   numeric check (weight between 20 and 400),
  waist    numeric check (waist  between 20 and 300),
  hip      numeric check (hip    between 20 and 300),
  chest    numeric check (chest  between 20 and 300),
  primary key (user_id, date)
);
create table if not exists public.body_goals (
  user_id      uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  weight_goal  numeric check (weight_goal between 20 and 400)
);

-- Reto con fechas (uno por pareja) y apuesta de cada semana
create table if not exists public.challenges (
  couple_id   uuid primary key references public.couples(id) on delete cascade,
  name        text not null,
  start_date  date not null,
  end_date    date not null,
  check (end_date > start_date)
);
create table if not exists public.bets (
  couple_id   uuid not null references public.couples(id) on delete cascade,
  week_start  date not null,
  stake       text not null,
  primary key (couple_id, week_start)
);

-- ---------- Funciones ----------

create or replace function public.is_partner(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.couples c
    where (c.user_a = auth.uid() and c.user_b = other)
       or (c.user_b = auth.uid() and c.user_a = other));
$$;

create or replace function public.in_couple(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.couples c
    where c.id = cid and auth.uid() in (c.user_a, c.user_b));
$$;

create or replace function public.new_couple_code() returns text
language sql volatile set search_path = '' as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;

-- Crea mi "pareja" con un código para invitar (si aún no tengo)
create or replace function public.ensure_couple() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if not exists (select 1 from public.couples where auth.uid() in (user_a, user_b)) then
    insert into public.couples (user_a, code) values (auth.uid(), public.new_couple_code())
    on conflict (user_a) do nothing;
  end if;
end $$;

create or replace function public.join_couple(invite text) returns void
language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if exists (select 1 from public.couples where auth.uid() in (user_a, user_b) and user_b is not null) then
    raise exception 'Ya tienes pareja vinculada';
  end if;
  select id into target_id from public.couples
   where code = upper(trim(invite)) and user_b is null and user_a <> auth.uid()
   for update;
  if target_id is null then raise exception 'Código no válido'; end if;
  delete from public.couples where user_a = auth.uid();
  update public.couples set user_b = auth.uid(), code = null where id = target_id;
end $$;

create or replace function public.leave_couple() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  update public.couples
     set user_a = case when user_a = auth.uid() then user_b else user_a end,
         user_b = null,
         code = public.new_couple_code()
   where auth.uid() in (user_a, user_b) and user_b is not null;
end $$;

-- Peso y medidas de mi pareja, solo con el detalle que haya elegido:
--   none = nada · pct = % de cambio desde su primer registro · full = el número real
create or replace function public.partner_body()
returns table (date date, weight numeric, waist numeric, hip numeric, chest numeric)
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select pr.* into p from public.profiles pr where public.is_partner(pr.user_id) limit 1;
  if p.user_id is null then return; end if;
  return query
  with base as (
    select
      (select b.weight from public.body_logs b where b.user_id = p.user_id and b.weight is not null order by b.date limit 1) w0,
      (select b.waist  from public.body_logs b where b.user_id = p.user_id and b.waist  is not null order by b.date limit 1) a0,
      (select b.hip    from public.body_logs b where b.user_id = p.user_id and b.hip    is not null order by b.date limit 1) h0,
      (select b.chest  from public.body_logs b where b.user_id = p.user_id and b.chest  is not null order by b.date limit 1) c0
  ), shown as (
    select b.date as d,
      case p.share_weight   when 'full' then b.weight when 'pct' then round((b.weight / base.w0 - 1) * 100, 1) end as w,
      case p.share_measures when 'full' then b.waist  when 'pct' then round((b.waist  / base.a0 - 1) * 100, 1) end as a,
      case p.share_measures when 'full' then b.hip    when 'pct' then round((b.hip    / base.h0 - 1) * 100, 1) end as h,
      case p.share_measures when 'full' then b.chest  when 'pct' then round((b.chest  / base.c0 - 1) * 100, 1) end as c
    from public.body_logs b, base
    where b.user_id = p.user_id
  )
  select s.d, s.w, s.a, s.h, s.c from shown s
  where coalesce(s.w, s.a, s.h, s.c) is not null
  order by s.d;
end $$;

-- ---------- Permisos ----------

grant select, insert, update, delete on
  public.profiles, public.habits, public.habit_logs, public.workouts,
  public.body_logs, public.body_goals, public.challenges, public.bets to authenticated;
grant select on public.couples to authenticated;

revoke execute on function
  public.is_partner(uuid), public.in_couple(uuid), public.new_couple_code(), public.ensure_couple(),
  public.join_couple(text), public.leave_couple(), public.partner_body() from public, anon;
grant execute on function
  public.is_partner(uuid), public.in_couple(uuid), public.ensure_couple(),
  public.join_couple(text), public.leave_couple(), public.partner_body() to authenticated;

-- ---------- Seguridad por filas ----------

alter table public.profiles   enable row level security;
alter table public.couples    enable row level security;
alter table public.habits     enable row level security;
alter table public.habit_logs enable row level security;
alter table public.workouts   enable row level security;
alter table public.body_logs  enable row level security;
alter table public.body_goals enable row level security;
alter table public.challenges enable row level security;
alter table public.bets       enable row level security;

drop policy if exists "own profile"       on public.profiles;
drop policy if exists "partner profile"   on public.profiles;
drop policy if exists "my couple"         on public.couples;
drop policy if exists "own habits"        on public.habits;
drop policy if exists "partner habits"    on public.habits;
drop policy if exists "own habit logs"    on public.habit_logs;
drop policy if exists "partner logs"      on public.habit_logs;
drop policy if exists "own workouts"      on public.workouts;
drop policy if exists "partner workouts"  on public.workouts;
drop policy if exists "own body"          on public.body_logs;
drop policy if exists "own goal"          on public.body_goals;
drop policy if exists "couple challenge"  on public.challenges;
drop policy if exists "couple bets"       on public.bets;

create policy "own profile"     on public.profiles for all    using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "partner profile" on public.profiles for select using (public.is_partner(user_id));

create policy "my couple" on public.couples for select using (auth.uid() in (user_a, user_b));

create policy "own habits"     on public.habits for all    using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "partner habits" on public.habits for select using (not private and public.is_partner(user_id));

create policy "own habit logs" on public.habit_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid()));
create policy "partner logs" on public.habit_logs for select
  using (public.is_partner(user_id) and exists (select 1 from public.habits h where h.id = habit_id and not h.private));

create policy "own workouts"     on public.workouts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "partner workouts" on public.workouts for select
  using (public.is_partner(user_id) and exists (select 1 from public.profiles p where p.user_id = workouts.user_id and p.share_workouts));

create policy "own body" on public.body_logs  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own goal" on public.body_goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "couple challenge" on public.challenges for all using (public.in_couple(couple_id)) with check (public.in_couple(couple_id));
create policy "couple bets"      on public.bets       for all using (public.in_couple(couple_id)) with check (public.in_couple(couple_id));
