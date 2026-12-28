# Game wallet settlement repair — implementation gate

Status: design and verification requirements; not a production migration.

## Why the current two-call flow is unsafe

The current virtual game flow performs a debit RPC and a separate credit RPC. A stable debit idempotency key prevents a repeated debit, but it does not make the payout atomic with the debit. A timeout between the two calls can leave a debited round awaiting reconciliation.

## Required settlement contract

The replacement must be one database transaction exposed through a narrowly granted RPC. Its input must include:

- authenticated user identity (derived from `auth.uid()`, never trusted from client JSON)
- stable client-generated `request_id` with strict UUID validation
- stable `session_id` / round identity
- immutable game identifier
- stake and payout as non-negative integer minor units (no floating-point currency)
- deterministic result payload and a server-validated game outcome

The database must:

1. Lock the user's wallet row before checking funds.
2. Insert or locate a unique operation keyed by (user_id, request_id).
3. On replay, return the exact stored result without another debit or credit.
4. Reject reuse of the same request_id with different game, stake, or outcome data.
5. Reject insufficient balance before any ledger mutation.
6. Apply debit and payout and write their ledger entries in the same transaction.
7. Persist the final round result and response before commit.
8. Roll back all writes if any ledger, balance, or round write fails.

The function must not accept a client-supplied user_id as authority. It must use a fixed search_path, schema-qualify all relations and helper functions, and have EXECUTE revoked from PUBLIC and anon. Grant only the authenticated role if the caller identity and game rules are verified inside the function, or service_role if the server-side endpoint is the only caller.

## Schema inspection required before implementation

Do not write a settlement migration until the isolated schema confirms:

- exact wallet balance table and column types
- exact game round/session table, primary key and status fields
- exact game wallet operation columns and unique indexes
- exact wallet transaction columns, foreign keys and CHECK constraint
- existing debit/credit function signatures and their locking semantics
- whether a round result can be persisted without introducing duplicate rounds

Do not assume names or columns from a prior audit summary. Inspect the actual migration history and current schema in a disposable local database first.

## Required tests

Run against a disposable Supabase local database, never the live project:

- first request succeeds and writes one round
- identical request replay returns the same response and changes no balances
- same request_id with altered stake/game/outcome is rejected
- insufficient funds causes no operation, ledger, or round write
- losing round debits stake exactly once
- winning round applies stake and payout exactly once
- forced ledger or round insert failure rolls back every write
- concurrent duplicate requests create one settlement only
- two concurrent distinct requests cannot overspend the same wallet
- USER cannot settle for another user
- inactive-user and game eligibility rules are enforced consistently
- anon/PUBLIC cannot execute privileged RPCs
- ADMIN and DISTRIBUTOR cannot use player game settlement to bypass their role rules

## Edge Function contract

The endpoint must require a bearer token and validate it. It must require a stable request_id from the client, validate its format and length, and pass it unchanged to the settlement RPC. It must not mint a new idempotency UUID for every HTTP retry. Do not deploy until the local SQL tests and endpoint integration tests pass.

## Production safety

The migration, Edge Function source and tests belong in the isolated rebuild branch first. No live SQL, Auth settings, RLS, Edge Function deployment, data migration, or production site deployment is authorized by this work item.
