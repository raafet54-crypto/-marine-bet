#!/usr/bin/env bash
set -euo pipefail

psql -v ON_ERROR_STOP=1 -f supabase/tests/fixtures/atomic_settlement_schema.sql
psql -v ON_ERROR_STOP=1 -f supabase/migrations/20261228200000_atomic_virtual_game_settlement.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/wallet_transaction_vocabulary.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/atomic_virtual_game_settlement.sql
psql -v ON_ERROR_STOP=1 -f supabase/tests/atomic_virtual_game_settlement.integration.sql

# Concurrent duplicate submissions must converge to one settlement.
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000004');
insert into public.profiles(id,role,demo_credits,is_active)
values ('10000000-0000-4000-8000-000000000004','user',50,true);
SQL

query="set role service_role; set request.jwt.claim.role='service_role'; select public.settle_virtual_game_round('10000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000005','ocean-roulette',10,0,'{\"won\":false,\"concurrent\":true}'::jsonb);"
psql -v ON_ERROR_STOP=1 -c "$query" > /tmp/settlement-a.log &
pid_a=$!
psql -v ON_ERROR_STOP=1 -c "$query" > /tmp/settlement-b.log &
pid_b=$!
wait "$pid_a"
wait "$pid_b"

psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if (select demo_credits from public.profiles where id='10000000-0000-4000-8000-000000000004') <> 40 then
  raise exception 'concurrent duplicate changed balance more than once';
 end if;
 if (select count(*) from public.demo_rounds where user_id='10000000-0000-4000-8000-000000000004' and request_id='20000000-0000-4000-8000-000000000005') <> 1 then
  raise exception 'concurrent duplicate created multiple rounds';
 end if;
 if (select count(*) from public.game_wallet_operations where user_id='10000000-0000-4000-8000-000000000004') <> 1 then
  raise exception 'concurrent duplicate created multiple debit operations';
 end if;
end $$;
select 'concurrent idempotency test passed' as result;
SQL
