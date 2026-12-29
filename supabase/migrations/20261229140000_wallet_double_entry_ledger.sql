begin;
create table if not exists public.wallet_ledger_accounts(
 id uuid primary key default gen_random_uuid(),
 account_code text not null unique,
 account_type text not null check(account_type in ('player_wallet','system')),
 owner_id uuid references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 check((account_type='player_wallet' and owner_id is not null) or (account_type='system' and owner_id is null))
);
create unique index if not exists wallet_ledger_one_wallet_per_user
 on public.wallet_ledger_accounts(owner_id) where account_type='player_wallet';
insert into public.wallet_ledger_accounts(account_code,account_type,owner_id)
values('system:virtual_issuance','system',null) on conflict(account_code) do nothing;

create table if not exists public.wallet_ledger_transactions(
 id uuid primary key default gen_random_uuid(),
 event_type text not null,
 actor_id uuid references public.profiles(id) on delete set null,
 source_table text not null default 'profiles',
 source_id text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create table if not exists public.wallet_ledger_entries(
 id bigint generated always as identity primary key,
 transaction_id uuid not null references public.wallet_ledger_transactions(id) on delete restrict,
 account_id uuid not null references public.wallet_ledger_accounts(id) on delete restrict,
 amount bigint not null check(amount<>0),
 created_at timestamptz not null default now()
);
create index if not exists wallet_ledger_entries_account_time_idx
 on public.wallet_ledger_entries(account_id,created_at desc);
create index if not exists wallet_ledger_transactions_actor_time_idx
 on public.wallet_ledger_transactions(actor_id,created_at desc);

alter table public.wallet_ledger_accounts enable row level security;
alter table public.wallet_ledger_transactions enable row level security;
alter table public.wallet_ledger_entries enable row level security;
revoke all on public.wallet_ledger_accounts,public.wallet_ledger_transactions,public.wallet_ledger_entries from anon,authenticated;
grant select on public.wallet_ledger_accounts,public.wallet_ledger_transactions,public.wallet_ledger_entries to authenticated;

drop policy if exists wallet_ledger_accounts_read on public.wallet_ledger_accounts;
create policy wallet_ledger_accounts_read on public.wallet_ledger_accounts for select to authenticated
using(account_type='player_wallet' and (
 owner_id=(select auth.uid())
 or (select private.current_actor_role())='admin'
 or exists(select 1 from public.profiles p where p.id=wallet_ledger_accounts.owner_id and p.distributor_id=(select auth.uid()))
));
drop policy if exists wallet_ledger_transactions_read on public.wallet_ledger_transactions;
create policy wallet_ledger_transactions_read on public.wallet_ledger_transactions for select to authenticated
using(
 actor_id=(select auth.uid())
 or (select private.current_actor_role())='admin'
 or exists(select 1 from public.wallet_ledger_entries e join public.wallet_ledger_accounts a on a.id=e.account_id
  where e.transaction_id=wallet_ledger_transactions.id and a.owner_id=(select auth.uid()))
 or exists(select 1 from public.wallet_ledger_entries e join public.wallet_ledger_accounts a on a.id=e.account_id
  join public.profiles p on p.id=a.owner_id where e.transaction_id=wallet_ledger_transactions.id and p.distributor_id=(select auth.uid()))
);
drop policy if exists wallet_ledger_entries_read on public.wallet_ledger_entries;
create policy wallet_ledger_entries_read on public.wallet_ledger_entries for select to authenticated
using(exists(select 1 from public.wallet_ledger_accounts a where a.id=wallet_ledger_entries.account_id
 and a.account_type='player_wallet' and (
 a.owner_id=(select auth.uid()) or (select private.current_actor_role())='admin'
 or exists(select 1 from public.profiles p where p.id=a.owner_id and p.distributor_id=(select auth.uid()))
)));

create or replace function private.ensure_wallet_ledger_account(p_user_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 insert into public.wallet_ledger_accounts(account_code,account_type,owner_id)
 values('player:'||p_user_id::text,'player_wallet',p_user_id)
 on conflict(account_code) do update set account_code=excluded.account_code
 returning id into v_id;
 return v_id;
end; $$;

create or replace function private.capture_profile_wallet_delta()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
 v_delta bigint;
 v_user_account uuid;
 v_system_account uuid;
 v_tx uuid;
 v_event text;
begin
 if tg_op='INSERT' then
   if coalesce(new.demo_credits,0)=0 then return new; end if;
   v_delta:=new.demo_credits;
 else
   v_delta:=new.demo_credits-old.demo_credits;
   if v_delta=0 then return new; end if;
 end if;
 v_user_account:=private.ensure_wallet_ledger_account(new.id);
 select id into v_system_account from public.wallet_ledger_accounts where account_code='system:virtual_issuance';
 v_event:=coalesce(nullif(current_setting('app.wallet_event',true),''),'balance_adjustment');
 insert into public.wallet_ledger_transactions(event_type,actor_id,source_table,source_id,metadata)
 values(v_event,auth.uid(),'profiles',new.id::text,
  jsonb_build_object('delta',v_delta,'username',new.username,'role',new.role))
 returning id into v_tx;
 insert into public.wallet_ledger_entries(transaction_id,account_id,amount)
 values(v_tx,v_user_account,v_delta),(v_tx,v_system_account,-v_delta);
 return new;
end; $$;
revoke all on function private.ensure_wallet_ledger_account(uuid),private.capture_profile_wallet_delta() from public,anon,authenticated;
drop trigger if exists capture_profile_wallet_delta on public.profiles;
create trigger capture_profile_wallet_delta
after insert or update of demo_credits on public.profiles
for each row execute function private.capture_profile_wallet_delta();

-- Backfill existing balances once as opening balances; no profile balance is changed.
do $$
declare r record; v_user_account uuid; v_system_account uuid; v_tx uuid;
begin
 select id into v_system_account from public.wallet_ledger_accounts where account_code='system:virtual_issuance';
 for r in select id,demo_credits,username,role from public.profiles where demo_credits<>0 loop
  v_user_account:=private.ensure_wallet_ledger_account(r.id);
  if not exists(select 1 from public.wallet_ledger_entries e join public.wallet_ledger_transactions t on t.id=e.transaction_id
    where e.account_id=v_user_account and t.event_type='opening_balance') then
   insert into public.wallet_ledger_transactions(event_type,source_table,source_id,metadata)
   values('opening_balance','profiles',r.id::text,jsonb_build_object('balance_at_migration',r.demo_credits,'username',r.username,'role',r.role))
   returning id into v_tx;
   insert into public.wallet_ledger_entries(transaction_id,account_id,amount)
   values(v_tx,v_user_account,r.demo_credits),(v_tx,v_system_account,-r.demo_credits);
  end if;
 end loop;
end $$;

create or replace view public.wallet_ledger_balances with(security_invoker=true) as
select a.owner_id as user_id,coalesce(sum(e.amount),0)::bigint as ledger_balance
from public.wallet_ledger_accounts a
left join public.wallet_ledger_entries e on e.account_id=a.id
where a.account_type='player_wallet'
group by a.owner_id;
revoke all on public.wallet_ledger_balances from anon,authenticated;
grant select on public.wallet_ledger_balances to authenticated;

-- Prevent client-side writes; all balance mutations remain server-side and are captured by the trigger.
revoke insert,update,delete on public.wallet_ledger_accounts,public.wallet_ledger_transactions,public.wallet_ledger_entries from anon,authenticated;
commit;