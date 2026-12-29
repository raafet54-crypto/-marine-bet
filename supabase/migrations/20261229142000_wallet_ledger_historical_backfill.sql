begin;
create unique index if not exists wallet_ledger_wallet_tx_source_unique
on public.wallet_ledger_transactions(source_table,source_id)
where source_table='wallet_transactions' and source_id is not null;

-- Replace the earlier snapshot-only opening entries with the full existing wallet transaction history.
delete from public.wallet_ledger_entries e
using public.wallet_ledger_transactions t
where e.transaction_id=t.id and t.event_type='opening_balance';
delete from public.wallet_ledger_transactions where event_type='opening_balance';

do $$
declare r record; v_user_account uuid; v_system_account uuid; v_tx uuid;
begin
 select id into v_system_account from public.wallet_ledger_accounts where account_code='system:virtual_issuance';
 for r in
  select wt.id,wt.user_id,wt.actor_id,wt.amount,wt.transaction_type,wt.description,wt.created_at
  from public.wallet_transactions wt
  where not exists(select 1 from public.wallet_ledger_transactions t
    where t.source_table='wallet_transactions' and t.source_id=wt.id::text)
  order by wt.id
 loop
  v_user_account:=private.ensure_wallet_ledger_account(r.user_id);
  insert into public.wallet_ledger_transactions(event_type,actor_id,source_table,source_id,metadata,created_at)
  values(coalesce(r.transaction_type,'historical_wallet_transaction'),r.actor_id,'wallet_transactions',r.id::text,
    jsonb_build_object('description',r.description,'historical_import',true),coalesce(r.created_at,now()))
  returning id into v_tx;
  insert into public.wallet_ledger_entries(transaction_id,account_id,amount,created_at)
  values(v_tx,v_user_account,r.amount,coalesce(r.created_at,now())),
        (v_tx,v_system_account,-r.amount,coalesce(r.created_at,now()));
 end loop;
end $$;

-- The residual opening entry reconciles any balance changes that predate wallet_transactions.
do $$
declare r record; v_user_account uuid; v_system_account uuid; v_history bigint; v_residual bigint; v_tx uuid;
begin
 select id into v_system_account from public.wallet_ledger_accounts where account_code='system:virtual_issuance';
 for r in select id,demo_credits,username,role from public.profiles loop
  v_user_account:=private.ensure_wallet_ledger_account(r.id);
  select coalesce(sum(e.amount),0) into v_history from public.wallet_ledger_entries e where e.account_id=v_user_account;
  v_residual:=r.demo_credits-v_history;
  if v_residual<>0 then
   insert into public.wallet_ledger_transactions(event_type,source_table,source_id,metadata)
   values('opening_balance','profiles',r.id::text,jsonb_build_object('reconciled_balance',r.demo_credits,'historical_wallet_entries',v_history,'residual',v_residual,'username',r.username,'role',r.role))
   returning id into v_tx;
   insert into public.wallet_ledger_entries(transaction_id,account_id,amount)
   values(v_tx,v_user_account,v_residual),(v_tx,v_system_account,-v_residual);
  end if;
 end loop;
end $$;
commit;