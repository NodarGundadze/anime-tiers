-- Only the Edge Function's service role can call this API. No grants to browser clients.
create schema if not exists tiers_private;
revoke all on schema tiers_private from public, anon, authenticated;
grant usage on schema tiers_private to service_role;

create table tiers_private.sessions (
  ticket text primary key check (ticket ~ '^[0-9a-f]{64}$'),
  owner_id integer not null check (owner_id > 0),
  expires_at timestamptz not null default now() + interval '12 hours'
);
create index sessions_expiry on tiers_private.sessions (expires_at);

create table tiers_private.libraries (
  owner_id integer primary key,
  revision bigint not null default 1,
  body jsonb not null check(octet_length(body::text) <= 1500000),
  saved_at timestamptz not null default now()
);

create table tiers_private.links (
  code uuid primary key default gen_random_uuid(),
  owner_id integer not null,
  body jsonb not null check(octet_length(body::text) <= 500000),
  created_at timestamptz not null default now()
);
create index tiers_link_owner on tiers_private.links(owner_id);
alter table tiers_private.sessions enable row level security;
alter table tiers_private.libraries enable row level security;
alter table tiers_private.links enable row level security;
revoke all on all tables in schema tiers_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema tiers_private to service_role;

create function public.anime_tiers(op text, ticket_hash text, viewer integer, payload jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, tiers_private as $$
declare
  uid integer;
  result jsonb;
  current_rev bigint;
begin
  if op = 'login' then
    delete from sessions where expires_at <= now();
    insert into sessions(ticket,owner_id) values(ticket_hash,viewer);
    return jsonb_build_object('userId',viewer);
  elsif op = 'view' then
    select body into result from links where code=(payload->>'code')::uuid;
    return coalesce(result,'{"error":404}'::jsonb);
  end if;

  select owner_id into uid from sessions where ticket=ticket_hash and expires_at>now();
  if uid is null then return '{"error":401}'; end if;
  if op = 'logout' then
    delete from sessions where ticket=ticket_hash;
    return '{}';
  elsif op = 'read' then
    select jsonb_build_object('revision',revision,'library',body,'saved',saved_at) into result
      from libraries where owner_id=uid;
    return coalesce(result,'{"revision":0}'::jsonb);
  elsif op = 'write' then
    if (payload->'library'->>'userId')::integer is distinct from uid then return '{"error":403}'; end if;
    if (payload->>'revision')::bigint=0 then
      insert into libraries(owner_id,body) values(uid,payload->'library')
        on conflict do nothing returning revision into current_rev;
    else
      update libraries set body=payload->'library',revision=revision+1,saved_at=now()
        where owner_id=uid and revision=(payload->>'revision')::bigint returning revision into current_rev;
    end if;
    if current_rev is null then return '{"error":409}'; end if;
    return jsonb_build_object('revision',current_rev);
  elsif op='share' then
    perform pg_advisory_xact_lock(41877, uid);
    if (select count(*) from links where owner_id=uid)>=30 then return '{"error":429}'; end if;
    insert into links(owner_id,body) values(uid,payload)
       returning jsonb_build_object('code',code) into result;
    return result;
  elsif op='links' then
    select jsonb_agg(jsonb_build_object('code',code,'name',body->>'name','created',created_at)
      order by created_at desc) into result from links where owner_id=uid;
    return jsonb_build_object('links',coalesce(result,'[]'::jsonb));
  elsif op='revoke' then
    delete from links where owner_id=uid and code=(payload->>'code')::uuid;
    return '{}';
  end if;
  return '{"error":400}';
end;
$$;
revoke all on function public.anime_tiers(text,text,integer,jsonb) from public, anon, authenticated;
grant execute on function public.anime_tiers(text,text,integer,jsonb) to service_role;
