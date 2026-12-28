-- Atomic, replay-safe virtual game settlement.
-- Branch-only migration. Do not apply to the production Supabase project before isolated tests.
begin;

alter table public.demo_rounds
  add column if not exists request_id uuid,
  add column if not exists result_data jsonb,
  add column if not exists balance_after bigint;

create unique index if not exists demo_rounds_user_request_id_uidx
  on public.demo_rounds (user_id, request_id)
  where request_id is not null;

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_transaction_type_check;

alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type = any (array[
    'welcome','game_stake','game_win','game_debit','game_credit',
    'bet_stake','bet_win','demo_adjustment','admin_grant','admin_adjustment',
    'distributor_transfer_out','distributor_transfer_in'
  ]::text[]));

create or replace function public.settle_virtual_game_round(
  p_user_id uuid,
  p_request_id uuid,
  p_game_key text,
  p_stake bigint,
  p_payout bigint,
  p_result jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_role text;
  v_balance bigint;
  v_game_id bigint;
  v_game_name text;
  v_round public.demo_rounds%rowtype;
  v_debit_key uuid;
  v_credit_key uuid;
begin
  -- This RPC is intended for the authenticated Edge Function using service_role only.
  v_role := current_setting('request.jwt.claim.role', true);
  if v_role is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_user_id is null or p_request_id is null then
    raise exception 'User and request identifiers are required';
  end if;
  if p_game_key is null or p_game_key !~ '^[a-z0-9][a-z0-9_-]{1,63}$' then
    raise exception 'Invalid game key';
  end if;
  if p_stake is null or p_stake < 1 or p_stake > 10000 then
    raise exception 'Invalid virtual stake';
  end if;
  if p_payout is null or p_payout < 0 or p_payout > 1000000 then
    raise exception 'Invalid virtual payout';
  end if;
  if p_result is null or pg_catalog.jsonb_typeof(p_result) <> 'object' then
    raise exception 'A result object is required';
  end if;

  select g.id, g.name into v_game_id, v_game_name
  from public.games g
  where g.slug = p_game_key and g.active = true and g.demo_mode = true
  for share;
  if not found then
    raise exception 'Active demo game not found';
  end if;

  -- Serialize all rounds for this wallet. This also makes concurrent retries converge.
  select p.demo_credits into v_balance
  from public.profiles p
  where p.id = p_user_id and p.role = 'user' and p.is_active = true
  for update;
  if not found then
    raise exception 'Active player account required';
  end if;

  select * into v_round
  from public.demo_rounds r
  where r.user_id = p_user_id and r.request_id = p_request_id
  for update;

  if found then
    if v_round.game_name <> v_game_name or v_round.stake <> p_stake then
      raise exception 'Request identifier already used for a different game or stake';
    end if;
    return pg_catalog.jsonb_build_object(
      'round_id', v_round.id,
      'balance', v_round.balance_after,
      'payout', v_round.payout,
      'result', coalesce(v_round.result_data, pg_catalog.jsonb_build_object('legacy_result',v_round.result)),
      'replayed', true
    );
  end if;

  if v_balance < p_stake then
    raise exception 'Insufficient virtual points' using errcode = 'P0001';
  end if;

  -- Stable, namespaced operation IDs: one debit and at most one credit per request.
  v_debit_key := (pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':debit'),1,8) || '-' ||
                  pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':debit'),9,4) || '-' ||
                  pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':debit'),13,4) || '-' ||
                  pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':debit'),17,4) || '-' ||
                  pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':debit'),21,12))::uuid;
  v_credit_key := (pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':credit'),1,8) || '-' ||
                   pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':credit'),9,4) || '-' ||
                   pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':credit'),13,4) || '-' ||
                   pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':credit'),17,4) || '-' ||
                   pg_catalog.substr(pg_catalog.md5(p_user_id::text || ':' || p_request_id::text || ':credit'),21,12))::uuid;

  update public.profiles
  set demo_credits = demo_credits - p_stake
  where id = p_user_id
  returning demo_credits into v_balance;

  insert into public.game_wallet_operations
    (user_id,game_key,session_id,idempotency_key,operation,amount,balance_after)
  values (p_user_id,p_game_key,p_request_id,v_debit_key,'debit',p_stake,v_balance);

  insert into public.wallet_transactions(user_id,actor_id,amount,transaction_type,description)
  values (p_user_id,p_user_id,-p_stake,'game_debit','Virtual game stake: ' || p_game_key);

  if p_payout > 0 then
    update public.profiles
    set demo_credits = demo_credits + p_payout
    where id = p_user_id
    returning demo_credits into v_balance;

    insert into public.game_wallet_operations
      (user_id,game_key,session_id,idempotency_key,operation,amount,balance_after)
    values (p_user_id,p_game_key,p_request_id,v_credit_key,'credit',p_payout,v_balance);

    insert into public.wallet_transactions(user_id,actor_id,amount,transaction_type,description)
    values (p_user_id,null,p_payout,'game_credit','Virtual game payout: ' || p_game_key);
  end if;

  insert into public.demo_rounds
    (user_id,game_id,game_name,stake,payout,result,request_id,result_data,balance_after)
  values
    (p_user_id,v_game_id,v_game_name,p_stake,p_payout,p_result::text,p_request_id,p_result,v_balance)
  returning * into v_round;

  return pg_catalog.jsonb_build_object(
    'round_id',v_round.id,
    'balance',v_balance,
    'payout',p_payout,
    'result',p_result,
    'replayed',false
  );
end;
$function$;

revoke all on function public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.settle_virtual_game_round(uuid,uuid,text,bigint,bigint,jsonb) to service_role;

revoke all on function public.game_wallet_deduct(text,uuid,uuid,bigint) from public, anon, authenticated;
grant execute on function public.game_wallet_deduct(text,uuid,uuid,bigint) to service_role;

create or replace function public.casino_normalize_game_name(p_name text)
returns text
language sql
immutable
strict
set search_path = pg_catalog
as $function$
  select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.btrim(p_name)), '[^[:alnum:]]+', '-', 'g'), '-');
$function$;

commit;
