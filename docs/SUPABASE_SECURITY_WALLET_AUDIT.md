# Supabase security and wallet audit

Audit date: 2026-12-28
Project inspected read-only: `MARINE-BET-PRO` (`gujmjxiadqqybrvreqzn`).
No database writes, migrations, function deployments, or data changes were performed.

## Confirmed high-priority defect

The CHECK constraint `wallet_transactions_transaction_type_check` permits:
`welcome`, `game_stake`, `game_win`, `bet_stake`, `bet_win`, `demo_adjustment`,
`admin_grant`, `admin_adjustment`, `distributor_transfer_out`, `distributor_transfer_in`.

However:
- `public.game_wallet_deduct` inserts transaction_type = `game_debit`.
- `private.game_wallet_credit` inserts transaction_type = `game_credit`.

Neither value is allowed by the current CHECK constraint. The roulette/crash Edge Function calls these functions, so its wallet operation can fail at the transaction insert. In the debit function, the failed insert rolls back that SQL function transaction, including the preceding balance update and game-wallet operation insert. The payout function has the same constraint mismatch.

This is a verified schema/function contract mismatch from live read-only inspection, not a simulated test. It has not been repaired.

## Other confirmed findings

1. Supabase Security Issues reports four SECURITY DEFINER functions in the exposed public schema executable by authenticated users:
   - `admin_create_demo_match`
   - `admin_set_demo_match_status`
   - `admin_update_demo_selection`
   - `game_wallet_deduct`

   Their inspected bodies include role/identity checks: the three admin RPCs require `auth.uid()` and a profile with role `admin`; `game_wallet_deduct` requires the caller's own active USER profile. This reduces the immediate risk, but public exposure should be minimized and function grants reviewed.

2. The `virtual-game-play` Edge Function is deployed with `verify_jwt=false`, but manually requires a Bearer token and validates it using `auth.getUser()`. This is not automatically an authentication bypass, but enabling platform JWT verification should be evaluated after confirming the deployed client headers and function behavior.

3. The game Edge Function generates fresh session/debit/credit idempotency UUIDs per HTTP request. A client retry after a lost response therefore becomes a new wallet operation rather than a replay of the original request. A stable client request key or server-managed game session key is needed for end-to-end retry safety.

4. Debit and payout are separate RPC transactions. A successful debit followed by a failed payout returns `payout_pending_manual_reconciliation`. This is not atomic end-to-end and requires a durable, retryable settlement design.

5. Security advisor reports leaked-password protection disabled.

6. Security advisor reports one mutable search_path function: `public.casino_normalize_game_name`.

7. Eleven tables have RLS enabled with no policies. This is not necessarily a vulnerability (it may intentionally deny all access), but access expectations and grants should be verified.

8. RLS inspection shows wallet transaction inserts are denied to authenticated users by policy; writes are expected through trusted database functions. Profile reads are scoped to self, admin, or assigned distributor. These policies still need negative tests under real authenticated roles.

## Business-rule checks from inspected function bodies

- Distributor-to-player transfer function locks the distributor balance, verifies the player is active and assigned to that distributor, and records both sides of the transfer.
- Admin distributor grant checks active ADMIN and active DISTRIBUTOR.
- Player account creation Edge Function sets initial demo balance to zero and checks active ADMIN.
- Admin create-player and distributor Edge Functions use manual bearer-token validation; they are deployed with `verify_jwt=false`.
- Account assignment function refuses to reassign a player that already has a distributor.

## Recommended repair sequence (not yet applied)

1. Resolve transaction type naming consistently. Either extend the CHECK constraint to include the two intended game operation types or change both functions to use the established `game_stake` / `game_win` vocabulary. Prefer one documented vocabulary and add a migration test that calls both paths in an isolated environment.
2. Redesign game round settlement so debit, outcome, payout, and ledger state are recoverable and idempotent across retries. Do not simply reuse fresh random idempotency keys on each retry.
3. Review and narrow EXECUTE grants for exposed SECURITY DEFINER functions; keep fixed empty search_path and fully qualify object names.
4. Set an explicit search_path for `casino_normalize_game_name` (or fully qualify built-ins as appropriate).
5. Enable leaked-password protection after reviewing current Auth settings and impact.
6. Add automated positive and negative tests for ADMIN, DISTRIBUTOR, USER, inactive accounts, wrong distributor, zero balance, insufficient balance, duplicate idempotency key, replay, and concurrent requests.
7. Only after isolated tests pass, prepare a reviewed migration and ask for explicit approval before applying it to the live project.

## Non-actions
- No production SQL was modified.
- No Edge Function was redeployed.
- No user/account/wallet data was changed.
