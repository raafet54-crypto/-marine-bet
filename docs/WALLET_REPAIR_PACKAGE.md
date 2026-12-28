# Wallet repair package

This package addresses the confirmed mismatch between wallet RPC writes and the CHECK constraint.

## Files
- `supabase/migrations/20261228190000_allow_game_wallet_transaction_types.sql`: adds the exact `game_debit` and `game_credit` transaction types used by the existing game wallet RPCs while retaining existing allowed values.
- `supabase/tests/wallet_transaction_vocabulary.sql`: catalog-level regression assertions, including the idempotency unique constraint.

## Scope and safety
- Prepared on `rebuild/clean-foundation` only.
- Not applied to the live Supabase project.
- Does not alter balances, accounts, roles, policies, or Edge Functions.
- Must be applied to an isolated local/test database and verified before production approval.

## Remaining work before live release
1. Refactor game round execution to use a stable request idempotency key across HTTP retries.
2. Implement one transactional settlement RPC (debit + payout + ledger + round result) and test concurrency/replay.
3. Narrow exposed function EXECUTE grants only after checking the frontend call paths and private wrapper dependencies.
4. Correct the mutable search_path warning.
5. Enable leaked-password protection after review.
6. Run role-based negative tests for inactive users, wrong distributor, and non-admin RPC access.
7. Deploy only after a tested migration, reviewed Edge Function version, and explicit production approval.
