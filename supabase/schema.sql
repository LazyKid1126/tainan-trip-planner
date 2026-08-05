create extension if not exists pgcrypto;

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  destination text not null,
  start_date date not null,
  end_date date not null check (end_date >= start_date and end_date - start_date <= 31),
  budget_cap integer not null default 6000 check (budget_cap >= 0),
  transport_per_person integer not null default 0 check (transport_per_person >= 0),
  invite_code_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 20),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table if not exists public.availability (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  available boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id, date)
);

create table if not exists public.duration_votes (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mode text not null check (mode in ('single', 'overnight')),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  client_key text not null,
  category text not null check (category in ('breakfast','morning','lunch','afternoon','dinner','nightlife','stay','pass')),
  title text not null check (char_length(title) between 1 and 100),
  description text,
  location text,
  source_label text not null,
  source_url text not null check (source_url ~ '^https://'),
  source_references jsonb not null default '[]'::jsonb,
  price_twd integer check (price_twd is null or price_twd >= 0),
  price_unit text not null default 'person' check (price_unit in ('person','room','group')),
  capacity integer not null default 1 check (capacity > 0),
  replaces_meal boolean not null default false,
  linked_proposal_keys jsonb not null default '[]'::jsonb,
  link_mode text check (link_mode is null or link_mode in ('includes','requires_any')),
  linked_slot text check (linked_slot is null or linked_slot in ('breakfast','morning','lunch','afternoon','dinner','nightlife','stay')),
  replaces_categories jsonb not null default '[]'::jsonb,
  covers_admission boolean not null default false,
  verified_at date,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (id, trip_id, category),
  unique (trip_id, client_key)
);

create table if not exists public.proposal_votes (
  trip_id uuid not null references public.trips(id) on delete cascade,
  proposal_id uuid,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null check (category in ('breakfast','morning','lunch','afternoon','dinner','nightlife','stay','pass')),
  stance text not null default 'proposal' check (stance in ('proposal','no_opinion','opt_out')),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id, category),
  foreign key (proposal_id, trip_id, category) references public.proposals(id, trip_id, category) on delete cascade,
  check ((stance = 'proposal' and proposal_id is not null) or (stance <> 'proposal' and proposal_id is null))
);

-- Keep the most useful copy of an existing duplicate nickname before enforcing
-- case-insensitive uniqueness. The trip creator wins, followed by the member
-- with the most availability and votes, then the earliest join time.
do $$
declare duplicate_member record;
begin
  for duplicate_member in
    select trip_id, user_id
    from (
      select tm.trip_id, tm.user_id,
        row_number() over (
          partition by tm.trip_id, lower(btrim(tm.display_name))
          order by
            case when t.created_by = tm.user_id then 1 else 0 end desc,
            (select count(*) from public.availability a where a.trip_id = tm.trip_id and a.user_id = tm.user_id and a.available) desc,
            ((select count(*) from public.duration_votes d where d.trip_id = tm.trip_id and d.user_id = tm.user_id)
              + (select count(*) from public.proposal_votes v where v.trip_id = tm.trip_id and v.user_id = tm.user_id)) desc,
            tm.joined_at asc
        ) as duplicate_rank
      from public.trip_members tm
      join public.trips t on t.id = tm.trip_id
    ) ranked
    where duplicate_rank > 1
  loop
    delete from public.proposal_votes where trip_id = duplicate_member.trip_id and user_id = duplicate_member.user_id;
    delete from public.duration_votes where trip_id = duplicate_member.trip_id and user_id = duplicate_member.user_id;
    delete from public.availability where trip_id = duplicate_member.trip_id and user_id = duplicate_member.user_id;
    delete from public.trip_members where trip_id = duplicate_member.trip_id and user_id = duplicate_member.user_id;
  end loop;
end $$;

create unique index if not exists trip_members_unique_display_name_ci
  on public.trip_members (trip_id, lower(btrim(display_name)));

create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.trip_members where trip_id = p_trip_id and user_id = auth.uid()) $$;

create or replace function public.create_trip(
  p_name text, p_destination text, p_start_date date, p_end_date date,
  p_budget_cap integer, p_transport_per_person integer, p_invite_code text, p_display_name text
) returns uuid language plpgsql security definer set search_path = public, extensions
as $$
declare new_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if char_length(trim(p_invite_code)) < 4 then raise exception 'Invite code is too short'; end if;
  insert into public.trips(name, destination, start_date, end_date, budget_cap, transport_per_person, invite_code_hash, created_by)
  values (trim(p_name), trim(p_destination), p_start_date, p_end_date, p_budget_cap, p_transport_per_person,
    encode(digest(upper(trim(p_invite_code)), 'sha256'), 'hex'), auth.uid()) returning id into new_trip_id;
  insert into public.trip_members(trip_id, user_id, display_name) values (new_trip_id, auth.uid(), trim(p_display_name));
  return new_trip_id;
end $$;

create or replace function public.join_trip(p_invite_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public, extensions
as $$
declare
  found_trip_id uuid;
  claimed_user_id uuid;
  chosen_name text := btrim(p_display_name);
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if char_length(chosen_name) not between 1 and 20 then raise exception 'Nickname must be 1 to 20 characters'; end if;
  select id into found_trip_id from public.trips
  where invite_code_hash = encode(digest(upper(trim(p_invite_code)), 'sha256'), 'hex');
  if found_trip_id is null then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(found_trip_id::text || ':' || lower(chosen_name), 0));
  select user_id into claimed_user_id
  from public.trip_members
  where trip_id = found_trip_id and lower(btrim(display_name)) = lower(chosen_name)
  for update;

  if claimed_user_id is null then
    insert into public.trip_members(trip_id, user_id, display_name)
    values (found_trip_id, auth.uid(), chosen_name)
    on conflict (trip_id, user_id) do update set display_name = excluded.display_name;
  elsif claimed_user_id = auth.uid() then
    update public.trip_members set display_name = chosen_name
    where trip_id = found_trip_id and user_id = auth.uid();
  else
    -- A nickname is the recoverable identity inside an invite-only trip.
    -- Move its votes and organizer role to the current anonymous session.
    delete from public.proposal_votes where trip_id = found_trip_id and user_id = auth.uid();
    delete from public.duration_votes where trip_id = found_trip_id and user_id = auth.uid();
    delete from public.availability where trip_id = found_trip_id and user_id = auth.uid();
    delete from public.trip_members where trip_id = found_trip_id and user_id = auth.uid();

    update public.trips set created_by = auth.uid()
    where id = found_trip_id and created_by = claimed_user_id;
    update public.proposals set created_by = auth.uid()
    where trip_id = found_trip_id and created_by = claimed_user_id;
    update public.availability set user_id = auth.uid()
    where trip_id = found_trip_id and user_id = claimed_user_id;
    update public.duration_votes set user_id = auth.uid()
    where trip_id = found_trip_id and user_id = claimed_user_id;
    update public.proposal_votes set user_id = auth.uid()
    where trip_id = found_trip_id and user_id = claimed_user_id;
    update public.trip_members set user_id = auth.uid(), display_name = chosen_name
    where trip_id = found_trip_id and user_id = claimed_user_id;
  end if;
  return found_trip_id;
end $$;

create or replace function public.remove_inactive_member(p_trip_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
declare removed_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.trips where id = p_trip_id and created_by = auth.uid()) then
    raise exception 'Only the trip organizer can remove members';
  end if;
  if p_user_id = auth.uid() then raise exception 'The organizer cannot remove themselves'; end if;
  if exists(select 1 from public.availability where trip_id = p_trip_id and user_id = p_user_id and available) then
    raise exception 'This member has selected an available date';
  end if;

  delete from public.proposal_votes where trip_id = p_trip_id and user_id = p_user_id;
  delete from public.duration_votes where trip_id = p_trip_id and user_id = p_user_id;
  delete from public.availability where trip_id = p_trip_id and user_id = p_user_id;
  delete from public.trip_members where trip_id = p_trip_id and user_id = p_user_id;
  get diagnostics removed_count = row_count;
  return removed_count > 0;
end $$;

revoke all on function public.create_trip(text,text,date,date,integer,integer,text,text) from public;
revoke all on function public.join_trip(text,text) from public;
revoke all on function public.remove_inactive_member(uuid,uuid) from public;
grant execute on function public.create_trip(text,text,date,date,integer,integer,text,text) to authenticated;
grant execute on function public.join_trip(text,text) to authenticated;
grant execute on function public.remove_inactive_member(uuid,uuid) to authenticated;

alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.availability enable row level security;
alter table public.duration_votes enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_votes enable row level security;

create policy "members read trips" on public.trips for select to authenticated using (public.is_trip_member(id));
create policy "members read membership" on public.trip_members for select to authenticated using (public.is_trip_member(trip_id));
create policy "members read availability" on public.availability for select to authenticated using (public.is_trip_member(trip_id));
create policy "users write own availability" on public.availability for all to authenticated using (public.is_trip_member(trip_id) and user_id = auth.uid()) with check (public.is_trip_member(trip_id) and user_id = auth.uid());
create policy "members read duration votes" on public.duration_votes for select to authenticated using (public.is_trip_member(trip_id));
create policy "users write own duration vote" on public.duration_votes for all to authenticated using (public.is_trip_member(trip_id) and user_id = auth.uid()) with check (public.is_trip_member(trip_id) and user_id = auth.uid());
create policy "members read proposals" on public.proposals for select to authenticated using (public.is_trip_member(trip_id));
create policy "members create proposals" on public.proposals for insert to authenticated with check (public.is_trip_member(trip_id) and created_by = auth.uid());
create policy "members read proposal votes" on public.proposal_votes for select to authenticated using (public.is_trip_member(trip_id));
create policy "users write own proposal vote" on public.proposal_votes for all to authenticated using (public.is_trip_member(trip_id) and user_id = auth.uid()) with check (public.is_trip_member(trip_id) and user_id = auth.uid());

do $$ begin
  alter publication supabase_realtime add table public.trip_members, public.availability, public.duration_votes, public.proposals, public.proposal_votes;
exception when duplicate_object then null;
end $$;
