-- Static regression checks for the wallet transaction vocabulary.
-- Run against an isolated Supabase local/test database after the migration.
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid)
    into v_def
  from pg_constraint c
  where c.conrelid = 'public.wallet_transactions'::regclass
    and c.conname = 'wallet_transactions_transaction_type_check';

  if v_def is null then
    raise exception 'wallet transaction type constraint is missing';
  end if;

  if position('game_debit' in v_def) = 0 then
    raise exception 'wallet constraint does not allow game_debit';
  end if;

  if position('game_credit' in v_def) = 0 then
    raise exception 'wallet constraint does not allow game_credit';
  end if;

  if position('admin_grant' in v_def) = 0
     or position('distributor_transfer_out' in v_def) = 0
     or position('distributor_transfer_in' in v_def) = 0 then
    raise exception 'wallet constraint lost an existing transaction type';
  end if;
end $$;

-- Confirm that game wallet idempotency is protected by a unique key.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.game_wallet_operations'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) like '%(user_id, idempotency_key)%'
  ) then
    raise exception 'game wallet idempotency unique constraint is missing';
  end if;
end $$;
