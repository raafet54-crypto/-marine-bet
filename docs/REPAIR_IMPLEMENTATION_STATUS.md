# Repair implementation status

Branch: `rebuild/clean-foundation`
Production database and Pages site: unchanged.

## Implemented in this branch

- A schema-aligned migration adds a stable `request_id` to demo rounds, a partial unique index per player/request, a stored JSON result, and the balance snapshot.
- `public.settle_virtual_game_round` performs wallet debit, optional payout, game operation ledger writes, wallet transaction writes, and round persistence in one PostgreSQL transaction.
- The RPC accepts calls only from `service_role`; the Edge Function validates the user's bearer token and passes the authenticated user ID to the trusted server-side RPC.
- The RPC locks the player profile row, rejects inactive/non-player accounts and insufficient balances, and returns the original stored settlement on a repeated request.
- Deterministic namespaced operation UUIDs protect the debit and payout ledger rows.
- `casino_normalize_game_name` now has a fixed `pg_catalog` search path and qualified built-ins.
- The Edge Function now uses the atomic RPC instead of two separate debit/credit calls.
- The browser client retains one request UUID for retries of the same pending game action and clears it only after success.
- SQL catalog regression checks cover schema shape, transaction vocabulary, RPC grants, and fixed search_path.
- GitHub Actions now runs Deno type checking before the repository quality script.

## Verification status

- The live schema was inspected read-only to align the migration with actual columns and constraints.
- GitHub Actions previously passed the static repository checks on commit `5a61a44f562953078acaf52b3e8fd182c22cacb9`.
- The first Deno type-check exposed nullable-input errors; those were corrected in the branch.
- A subsequent Deno run for the corrected commit has not yet been observed as completed.
- No local Supabase/Postgres test database was available in this workflow. The SQL migration and functional concurrency/rollback cases have therefore NOT been executed.
- The SQL catalog test file is committed but has not been run.
- Leaked-password protection remains a dashboard Auth setting and is documented, not changed.
- EXECUTE grants on the other exposed SECURITY DEFINER functions remain a release gate until frontend and Edge Function call paths are reviewed end-to-end.

## Release gate

Do not deploy the migration or Edge Function to the connected production project until an isolated Supabase database has run the migration and passed replay, conflict, insufficient-balance, rollback, concurrency, and role-permission tests. Then run Supabase security advisors and obtain explicit approval for production deployment.
