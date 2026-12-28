# Final validation ledger — 28 Dec 2026

## Completed in isolated CI

The workflow runs against an ephemeral PostgreSQL 16 service, never the connected MARINE-BET-PRO database.

The successful run 24 confirmed:
- Migration applies to a disposable schema aligned with the inspected live table/column names.
- A winning round debits stake and credits payout in one transaction.
- A losing round debits stake without a credit.
- A duplicate request returns the original settlement without a second debit/round.
- Insufficient balance is rejected without wallet or round writes.
- Inactive player accounts are rejected.
- Request ID reuse with a different stake is rejected.
- anon/authenticated cannot execute the settlement RPC; service_role can.
- Two concurrent identical requests converge to one round and one debit.

The integration suite was subsequently extended with a forced payout-ledger failure test to verify transaction rollback. That extension must pass in a fresh CI run before this ledger is considered complete.

## Corrected integration detail

The actual game catalog uses `ocean-roulette` and `ocean-crash` slugs, not `roulette` and `crash`. The Edge Function now maps the public game choices to those existing slugs. This was found by read-only inspection of the live catalog.

## Remaining production-only setting

Leaked-password protection is an Auth configuration setting, not a SQL migration. The connected Supabase tools expose no Auth setting mutation action, and it must not be simulated by an ineffective SQL change. Enable it in Supabase Dashboard → Authentication → Settings → Password Security → Leaked Password Protection. Verify the saved state before production release.

## Function grants review

The frontend directly invokes the three admin demo-match RPCs through authenticated Supabase client calls. Their existing authenticated EXECUTE grants are therefore required by the current frontend. Their SECURITY DEFINER bodies were previously inspected and enforce the admin role check internally. Do not revoke those grants without first migrating the frontend to a different trusted server endpoint. The game settlement RPC is separately restricted to service_role.

## Release decision

No production migration, function deployment, Auth setting change, or branch merge has been performed. Do not release until:
1. The latest CI run passes both Deno type-check and PostgreSQL integration (including forced rollback).
2. Leaked-password protection is enabled and verified in Auth settings.
3. A final Supabase security issue scan is reviewed.
4. Production deployment is explicitly approved.
