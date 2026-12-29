begin;
create schema if not exists private;

-- Sharpline: immutable history of each selection price.
create table if not exists public.market_price_history (
 id bigint generated always as identity primary key,
 market_id bigint not null references public.markets(id) on delete restrict,
 selection_id bigint not null references public.selections(id) on delete restrict,
 decimal_odds numeric(12,4) not null check(decimal_odds>1),
 is_active boolean not null,
 odds_mode text not null check(odds_mode in ('auto','manual')),
 odds_source text not null check(odds_source in ('simulated','statistical_model','external')),
 observed_at timestamptz not null,
 recorded_at timestamptz not null default now()
);
create index if not exists market_price_history_selection_time_idx on public.market_price_history(selection_id,observed_at desc);
alter table public.market_price_history enable row level security;
revoke all on public.market_price_history from anon,authenticated;
grant select on public.market_price_history to authenticated;
drop policy if exists market_price_history_read on public.market_price_history;
create policy market_price_history_read on public.market_price_history for select to authenticated
using (exists(select 1 from public.markets mk join public.matches mt on mt.id=mk.match_id
 where mk.id=market_price_history.market_id and mt.demo_mode=true));

create or replace function private.capture_selection_price_history()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_source text;
begin
 select odds_source into v_source from public.markets where id=new.market_id;
 if v_source is null then raise exception 'Market missing or has no odds source'; end if;
 insert into public.market_price_history(market_id,selection_id,decimal_odds,is_active,odds_mode,odds_source,observed_at)
 values(new.market_id,new.id,new.odds,new.active,new.odds_mode,v_source,coalesce(new.updated_at,now()));
 return new;
end; $$;
revoke all on function private.capture_selection_price_history() from public,anon,authenticated;
drop trigger if exists capture_selection_price_history on public.selections;
create trigger capture_selection_price_history after insert or update of odds,active,odds_mode
on public.selections for each row execute function private.capture_selection_price_history();

-- OpenBookie: a separate match-prediction pool mode, isolated from demo bet slips and wallet credits.
create table if not exists public.prediction_pools(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete restrict,
 title text not null check(length(trim(title)) between 3 and 100),
 description text,
 competition text,
 visibility text not null default 'private' check(visibility in ('private','public')),
 invite_code uuid not null default gen_random_uuid() unique,
 status text not null default 'open' check(status in ('open','locked','completed','cancelled')),
 lock_at timestamptz,
 scoring_rule_version integer not null default 1 check(scoring_rule_version>=1),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.prediction_pool_members(
 pool_id uuid not null references public.prediction_pools(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete restrict,
 member_role text not null default 'member' check(member_role in ('owner','member')),
 joined_at timestamptz not null default now(),
 primary key(pool_id,user_id)
);
create table if not exists public.match_predictions(
 id uuid primary key default gen_random_uuid(),
 pool_id uuid not null references public.prediction_pools(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete restrict,
 match_id bigint not null references public.matches(id) on delete restrict,
 predicted_home_score integer not null check(predicted_home_score between 0 and 99),
 predicted_away_score integer not null check(predicted_away_score between 0 and 99),
 submitted_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(pool_id,user_id,match_id)
);
create table if not exists public.prediction_points(
 id bigint generated always as identity primary key,
 pool_id uuid not null references public.prediction_pools(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete restrict,
 match_id bigint not null references public.matches(id) on delete restrict,
 points integer not null check(points>=0),
 exact_score boolean not null default false,
 correct_outcome boolean not null default false,
 scoring_rule_version integer not null default 1 check(scoring_rule_version>=1),
 calculated_at timestamptz not null default now(),
 unique(pool_id,user_id,match_id,scoring_rule_version)
);
create table if not exists public.prediction_pool_audit(
 id bigint generated always as identity primary key,
 pool_id uuid not null references public.prediction_pools(id) on delete cascade,
 actor_id uuid references public.profiles(id) on delete set null,
 action text not null,
 target_user_id uuid references public.profiles(id) on delete set null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists prediction_pool_members_user_idx on public.prediction_pool_members(user_id,joined_at desc);
create index if not exists match_predictions_match_idx on public.match_predictions(match_id,pool_id);
create index if not exists prediction_points_standings_idx on public.prediction_points(pool_id,user_id);

alter table public.prediction_pools enable row level security;
alter table public.prediction_pool_members enable row level security;
alter table public.match_predictions enable row level security;
alter table public.prediction_points enable row level security;
alter table public.prediction_pool_audit enable row level security;
revoke all on public.prediction_pools,public.prediction_pool_members,public.match_predictions,public.prediction_points,public.prediction_pool_audit from anon,authenticated;
grant select on public.prediction_pools,public.prediction_pool_members,public.match_predictions,public.prediction_points to authenticated;

-- SECURITY DEFINER helpers avoid recursive RLS joins between pools and members.
create or replace function private.is_pool_member(p_pool_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.prediction_pool_members pm where pm.pool_id=p_pool_id and pm.user_id=p_user_id); $$;
create or replace function private.is_pool_owner(p_pool_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.prediction_pools p where p.id=p_pool_id and p.owner_id=p_user_id); $$;
revoke all on function private.is_pool_member(uuid,uuid),private.is_pool_owner(uuid,uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.is_pool_member(uuid,uuid),private.is_pool_owner(uuid,uuid) to authenticated;

drop policy if exists prediction_pools_read on public.prediction_pools;
create policy prediction_pools_read on public.prediction_pools for select to authenticated
using(visibility='public' or owner_id=(select auth.uid()) or private.is_pool_member(id,(select auth.uid())));
drop policy if exists prediction_pool_members_read on public.prediction_pool_members;
create policy prediction_pool_members_read on public.prediction_pool_members for select to authenticated
using(user_id=(select auth.uid()) or private.is_pool_owner(pool_id,(select auth.uid())) or private.is_pool_member(pool_id,(select auth.uid())));
drop policy if exists match_predictions_read on public.match_predictions;
create policy match_predictions_read on public.match_predictions for select to authenticated
using(user_id=(select auth.uid()) or private.is_pool_owner(pool_id,(select auth.uid())) or
 (private.is_pool_member(pool_id,(select auth.uid())) and exists(select 1 from public.matches m where m.id=match_predictions.match_id and m.status='finished')));
drop policy if exists prediction_points_read on public.prediction_points;
create policy prediction_points_read on public.prediction_points for select to authenticated
using(private.is_pool_member(pool_id,(select auth.uid())) or private.is_pool_owner(pool_id,(select auth.uid())));
drop policy if exists prediction_pool_audit_owner_read on public.prediction_pool_audit;
create policy prediction_pool_audit_owner_read on public.prediction_pool_audit for select to authenticated
using(private.is_pool_owner(pool_id,(select auth.uid())));

create or replace function private.create_prediction_pool(p_title text,p_description text default null,p_competition text default null,p_visibility text default 'private',p_lock_at timestamptz default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); pid uuid;
begin
 if u is null then raise exception 'Login required'; end if;
 if not exists(select 1 from public.profiles where id=u and is_active=true) then raise exception 'Active account required'; end if;
 if length(trim(coalesce(p_title,''))) not between 3 and 100 then raise exception 'Invalid pool title'; end if;
 if p_visibility not in ('private','public') then raise exception 'Invalid visibility'; end if;
 if p_lock_at is not null and p_lock_at<=now() then raise exception 'Lock time must be in the future'; end if;
 insert into public.prediction_pools(owner_id,title,description,competition,visibility,lock_at)
 values(u,trim(p_title),p_description,p_competition,p_visibility,p_lock_at) returning id into pid;
 insert into public.prediction_pool_members(pool_id,user_id,member_role) values(pid,u,'owner');
 insert into public.prediction_pool_audit(pool_id,actor_id,action) values(pid,u,'pool_created');
 return pid;
end; $$;

create or replace function private.join_prediction_pool(p_pool_id uuid,p_invite_code uuid default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); p public.prediction_pools%rowtype;
begin
 if u is null then raise exception 'Login required'; end if;
 if not exists(select 1 from public.profiles where id=u and is_active=true) then raise exception 'Active account required'; end if;
 select * into p from public.prediction_pools where id=p_pool_id for update;
 if not found or p.status<>'open' then raise exception 'Pool unavailable'; end if;
 if p.visibility='private' and (p_invite_code is null or p.invite_code<>p_invite_code) and p.owner_id<>u then raise exception 'Valid private pool invitation required'; end if;
 if p.lock_at is not null and now()>=p.lock_at then raise exception 'Pool entry is locked'; end if;
 insert into public.prediction_pool_members(pool_id,user_id,member_role) values(p_pool_id,u,case when p.owner_id=u then 'owner' else 'member' end) on conflict do nothing;
 insert into public.prediction_pool_audit(pool_id,actor_id,action,target_user_id) values(p_pool_id,u,'member_joined',u);
 return jsonb_build_object('pool_id',p_pool_id,'joined',true);
end; $$;

create or replace function private.submit_match_prediction(p_pool_id uuid,p_match_id bigint,p_home_score integer,p_away_score integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); p public.prediction_pools%rowtype; m public.matches%rowtype; pid uuid;
begin
 if u is null then raise exception 'Login required'; end if;
 if p_home_score not between 0 and 99 or p_away_score not between 0 and 99 then raise exception 'Invalid score'; end if;
 if not exists(select 1 from public.prediction_pool_members where pool_id=p_pool_id and user_id=u) then raise exception 'Pool membership required'; end if;
 select * into p from public.prediction_pools where id=p_pool_id for update;
 if not found or p.status<>'open' or (p.lock_at is not null and now()>=p.lock_at) then raise exception 'Pool predictions are locked'; end if;
 select * into m from public.matches where id=p_match_id;
 if not found or m.status<>'upcoming' or m.starts_at is null or now()>=m.starts_at then raise exception 'Predictions closed for this match'; end if;
 insert into public.match_predictions(pool_id,user_id,match_id,predicted_home_score,predicted_away_score)
 values(p_pool_id,u,p_match_id,p_home_score,p_away_score)
 on conflict(pool_id,user_id,match_id) do update set predicted_home_score=excluded.predicted_home_score,predicted_away_score=excluded.predicted_away_score,updated_at=now()
 returning id into pid;
 insert into public.prediction_pool_audit(pool_id,actor_id,action,target_user_id,details)
 values(p_pool_id,u,'prediction_submitted',u,jsonb_build_object('match_id',p_match_id,'prediction_id',pid));
 return jsonb_build_object('prediction_id',pid,'saved',true);
end; $$;

create or replace function private.score_prediction_match(p_pool_id uuid,p_match_id bigint)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); m public.matches%rowtype; p public.prediction_pools%rowtype; n integer;
begin
 if u is null or not exists(select 1 from public.profiles where id=u and role='admin') then raise exception 'Admin permission required'; end if;
 select * into m from public.matches where id=p_match_id;
 if not found or m.status<>'finished' then raise exception 'Finished match required'; end if;
 select * into p from public.prediction_pools where id=p_pool_id;
 if not found then raise exception 'Pool not found'; end if;
 insert into public.prediction_points(pool_id,user_id,match_id,points,exact_score,correct_outcome,scoring_rule_version)
 select x.pool_id,x.user_id,x.match_id,
 case when x.predicted_home_score=m.home_score and x.predicted_away_score=m.away_score then 3
 when sign(x.predicted_home_score-x.predicted_away_score)=sign(m.home_score-m.away_score) then 1 else 0 end,
 (x.predicted_home_score=m.home_score and x.predicted_away_score=m.away_score),
 (sign(x.predicted_home_score-x.predicted_away_score)=sign(m.home_score-m.away_score)),
 p.scoring_rule_version
 from public.match_predictions x where x.pool_id=p_pool_id and x.match_id=p_match_id
 on conflict(pool_id,user_id,match_id,scoring_rule_version) do update set points=excluded.points,exact_score=excluded.exact_score,correct_outcome=excluded.correct_outcome,calculated_at=now();
 get diagnostics n=row_count;
 insert into public.prediction_pool_audit(pool_id,actor_id,action,details)
 values(p_pool_id,u,'match_scored',jsonb_build_object('match_id',p_match_id,'count',n,'version',p.scoring_rule_version));
 return jsonb_build_object('scored',n,'match_id',p_match_id);
end; $$;

create or replace function public.create_prediction_pool(p_title text,p_description text default null,p_competition text default null,p_visibility text default 'private',p_lock_at timestamptz default null)
returns uuid language sql security invoker set search_path='' as $$ select private.create_prediction_pool(p_title,p_description,p_competition,p_visibility,p_lock_at); $$;
create or replace function public.join_prediction_pool(p_pool_id uuid,p_invite_code uuid default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.join_prediction_pool(p_pool_id,p_invite_code); $$;
create or replace function public.submit_match_prediction(p_pool_id uuid,p_match_id bigint,p_home_score integer,p_away_score integer)
returns jsonb language sql security invoker set search_path='' as $$ select private.submit_match_prediction(p_pool_id,p_match_id,p_home_score,p_away_score); $$;
create or replace function public.score_prediction_match(p_pool_id uuid,p_match_id bigint)
returns jsonb language sql security invoker set search_path='' as $$ select private.score_prediction_match(p_pool_id,p_match_id); $$;

grant usage on schema private to authenticated;
grant execute on function private.create_prediction_pool(text,text,text,text,timestamptz),private.join_prediction_pool(uuid,uuid),private.submit_match_prediction(uuid,bigint,integer,integer),private.score_prediction_match(uuid,bigint) to authenticated;
revoke all on function public.create_prediction_pool(text,text,text,text,timestamptz),public.join_prediction_pool(uuid,uuid),public.submit_match_prediction(uuid,bigint,integer,integer),public.score_prediction_match(uuid,bigint) from public,anon;
grant execute on function public.create_prediction_pool(text,text,text,text,timestamptz),public.join_prediction_pool(uuid,uuid),public.submit_match_prediction(uuid,bigint,integer,integer),public.score_prediction_match(uuid,bigint) to authenticated;

create or replace view public.prediction_pool_standings with (security_invoker=true) as
select pm.pool_id,pm.user_id,coalesce(sum(pp.points),0)::bigint total_points,count(pp.id)::integer scored_matches,
rank() over(partition by pm.pool_id order by coalesce(sum(pp.points),0) desc) as rank
from public.prediction_pool_members pm left join public.prediction_points pp on pp.pool_id=pm.pool_id and pp.user_id=pm.user_id
group by pm.pool_id,pm.user_id;
revoke all on public.prediction_pool_standings from anon,authenticated;
grant select on public.prediction_pool_standings to authenticated;

commit;