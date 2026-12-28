\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
 ('10000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000003');
insert into public.profiles(id,role,demo_credits,is_active) values
 ('10000000-0000-4000-8000-000000000001','user',100,true),
 ('10000000-0000-4000-8000-000000000002','user',5,true),
 ('10000000-0000-4000-8000-000000000003','user',100,false);
commit;

-- Set the role claim as Supabase service_role would; calls run under the service role.
set role service_role;
select set_config('request.jwt.claim.role','service_role',false);

-- Win settlement: 100 - 10 + 25 = 115.
select public.settle_virtual_game_round(
 '10000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001',
 'ocean-roulette',10,25,'{"won":true,"test":true}'::jsonb
);
do $test$$test$ begin
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000001')<>115 then
  raise exception 'win balance mismatch';
 end if;
 if (select count(*) from public.demo_rounds where request_id='20000000-0000-4000-8000-000000000001')<>1 then
  raise exception 'round not stored exactly once';
 end if;
 if (select count(*) from public.wallet_transactions where user_id='10000000-0000-4000-8000-000000000001')<>2 then
  raise exception 'expected debit and credit ledger rows';
 end if;
end $test$$test$;

-- Replay returns original round without another debit or payout.
select public.settle_virtual_game_round(
 '10000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001',
 'ocean-roulette',10,999,'{"won":false,"retry":true}'::jsonb
);
do $test$$test$ begin
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000001')<>115 then
  raise exception 'replay changed balance';
 end if;
 if (select count(*) from public.demo_rounds where user_id='10000000-0000-4000-8000-000000000001')<>1 then
  raise exception 'replay created duplicate round';
 end if;
end $test$$test$;

-- Loss settlement: 100 - 20 = 80, no credit row.
select public.settle_virtual_game_round(
 '10000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000002',
 'ocean-crash',20,0,'{"won":false}'::jsonb
);
do $test$$test$ begin
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000001')<>95 then
  raise exception 'loss balance mismatch';
 end if;
end $test$$test$;

-- Insufficient balance must roll back all writes.
do $test$$test$ begin
 begin
  perform public.settle_virtual_game_round(
   '10000000-0000-4000-8000-000000000002',
   '20000000-0000-4000-8000-000000000003',
   'ocean-roulette',10,0,'{"won":false}'::jsonb
  );
  raise exception 'insufficient balance was accepted';
 exception when others then
  if sqlerrm='insufficient balance was accepted' then raise; end if;
 end;
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000002')<>5 then
  raise exception 'insufficient balance changed wallet';
 end if;
 if exists(select 1 from public.demo_rounds where request_id='20000000-0000-4000-8000-000000000003') then
  raise exception 'insufficient balance stored round';
 end if;
end $test$$test$;


-- Forced ledger failure must roll back the preceding balance update and debit insert.
reset role;
create or replace function public.test_reject_game_credit()
returns trigger language plpgsql as $test$
begin
 if new.transaction_type='game_credit' then raise exception 'forced test ledger failure'; end if;
 return new;
end $test$;
create trigger test_reject_game_credit
before insert on public.wallet_transactions
for each row execute function public.test_reject_game_credit();

do $test$ begin
 begin
  perform public.settle_virtual_game_round(
   '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000006',
   'ocean-roulette',7,12,'{"won":true,"rollback":true}'::jsonb
  );
  raise exception 'forced ledger failure was ignored';
 exception when others then
  if sqlerrm='forced ledger failure was ignored' then raise; end if;
  if sqlerrm<>'forced test ledger failure' then raise; end if;
 end;
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000001')<>95 then
  raise exception 'failed settlement did not roll back wallet balance';
 end if;
 if exists(select 1 from public.demo_rounds where request_id='20000000-0000-4000-8000-000000000006') then
  raise exception 'failed settlement stored a round';
 end if;
 if exists(select 1 from public.game_wallet_operations where session_id='20000000-0000-4000-8000-000000000006') then
  raise exception 'failed settlement stored wallet operations';
 end if;
end $test$;
reset role;
drop trigger test_reject_game_credit on public.wallet_transactions;
drop function public.test_reject_game_credit();

-- Inactive player is rejected.
do $test$$test$ begin
 begin
  perform public.settle_virtual_game_round(
   '10000000-0000-4000-8000-000000000003',
   '20000000-0000-4000-8000-000000000004',
   'ocean-roulette',1,0,'{"won":false}'::jsonb
  );
  raise exception 'inactive player was accepted';
 exception when others then
  if sqlerrm='inactive player was accepted' then raise; end if;
 end;
end $test$$test$;

-- Reusing a request UUID for different stake is rejected.
do $test$$test$ begin
 begin
  perform public.settle_virtual_game_round(
   '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001',
   'ocean-roulette',11,0,'{"won":false}'::jsonb
  );
  raise exception 'request collision was accepted';
 exception when others then
  if sqlerrm='request collision was accepted' then raise; end if;
 end;
end $test$$test$;

reset role;
do $test$ begin
 if has_function_privilege('authenticated','public.game_wallet_deduct(text,uuid,uuid,bigint)','EXECUTE') then
  raise exception 'authenticated can execute legacy wallet debit RPC';
 end if;
 if not has_function_privilege('service_role','public.game_wallet_deduct(text,uuid,uuid,bigint)','EXECUTE') then
  raise exception 'service_role cannot execute legacy wallet debit RPC';
 end if;
 if has_function_privilege('anon','public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb)','EXECUTE') then
  raise exception 'anon can execute settlement';
 end if;
 if has_function_privilege('authenticated','public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb)','EXECUTE') then
  raise exception 'authenticated can execute settlement';
 end if;
 if not has_function_privilege('service_role','public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb)','EXECUTE') then
  raise exception 'service_role cannot execute settlement';
 end if;
end $test$$test$;
select 'atomic settlement integration tests passed' as result;
