-- Catalog-level regression checks for the atomic settlement migration.
-- Run after migrations in an isolated Supabase local database.
do $$
declare
  v_fn regprocedure := 'public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb)'::regprocedure;
  v_constraint text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='demo_rounds' and column_name='request_id'
  ) then raise exception 'demo_rounds.request_id missing'; end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname='public' and indexname='demo_rounds_user_request_id_uidx'
  ) then raise exception 'unique round request index missing'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='demo_rounds' and column_name='balance_after'
  ) then raise exception 'demo_rounds.balance_after missing'; end if;

  select pg_get_constraintdef(oid) into v_constraint
  from pg_constraint
  where conrelid='public.wallet_transactions'::regclass
    and conname='wallet_transactions_transaction_type_check';
  if v_constraint is null
     or position('game_debit' in v_constraint)=0
     or position('game_credit' in v_constraint)=0 then
    raise exception 'game wallet ledger transaction vocabulary is incomplete';
  end if;

  if has_function_privilege('anon',v_fn,'EXECUTE')
     or has_function_privilege('authenticated',v_fn,'EXECUTE')
     or not has_function_privilege('service_role',v_fn,'EXECUTE') then
    raise exception 'settlement RPC grants are not restricted to service_role';
  end if;

  if not exists (
    select 1 from pg_proc p
    where p.oid='public.casino_normalize_game_name(text)'::regprocedure
      and p.proconfig @> array['search_path=pg_catalog']
  ) then
    raise exception 'casino_normalize_game_name search_path is not fixed';
  end if;
end $$;

-- Functional integration cases must be run with disposable test users/wallets:
-- 1) first loss: balance decreases by stake; one debit operation and one round.
-- 2) first win: balance decreases by stake then increases by payout in the same commit.
-- 3) same user/request_id retry: exact stored round/result/balance; no additional ledger rows.
-- 4) concurrent same request_id: one round and one debit only.
-- 5) concurrent distinct requests: row lock prevents overspending.
-- 6) insufficient balance: no operation, ledger or round rows are committed.
-- 7) inactive player / non-user role / missing demo game: rejected with no writes.
-- 8) authenticated, anon and PUBLIC cannot execute the service-role RPC.
-- 9) forced ledger/round insert error rolls back balance and every preceding insert.
