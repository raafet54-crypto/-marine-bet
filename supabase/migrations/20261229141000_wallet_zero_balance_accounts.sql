begin;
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
 v_user_account:=private.ensure_wallet_ledger_account(new.id);
 if tg_op='INSERT' then
   v_delta:=coalesce(new.demo_credits,0);
   if v_delta=0 then return new; end if;
 else
   v_delta:=new.demo_credits-old.demo_credits;
   if v_delta=0 then return new; end if;
 end if;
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

insert into public.wallet_ledger_accounts(account_code,account_type,owner_id)
select 'player:'||p.id::text,'player_wallet',p.id
from public.profiles p
on conflict(account_code) do nothing;
commit;