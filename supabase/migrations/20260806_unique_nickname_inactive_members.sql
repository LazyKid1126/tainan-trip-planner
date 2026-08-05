begin;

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

revoke all on function public.remove_inactive_member(uuid,uuid) from public;
grant execute on function public.remove_inactive_member(uuid,uuid) to authenticated;

commit;
