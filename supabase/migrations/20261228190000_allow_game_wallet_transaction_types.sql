-- Wallet vocabulary repair for the virtual-game ledger.
-- Apply only after review and isolated database tests. Never run against production automatically.
begin;

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_transaction_type_check;

alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type = any (array[
    'welcome',
    'game_stake',
    'game_win',
    'game_debit',
    'game_credit',
    'bet_stake',
    'bet_win',
    'demo_adjustment',
    'admin_grant',
    'admin_adjustment',
    'distributor_transfer_out',
    'distributor_transfer_in'
  ]::text[]));

comment on constraint wallet_transactions_transaction_type_check on public.wallet_transactions
  is 'Allows audited virtual wallet movements, including game_debit/game_credit used by the game wallet RPCs.';

commit;
