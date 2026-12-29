# Marine BET — Sharpline + OpenBookie Integration Plan

## Purpose

Marine BET remains a play-money sports simulation. This document defines how to combine the strongest data and betting-engine ideas from Sharpline with the prediction-pool and competition features found in OpenBookie Sportbook, without importing either project's legacy stack wholesale.

No real-money deposits, withdrawals, payment instruments, custody, or external wallet connections are in scope.

## Source projects and what we take

### Sharpline (primary engine reference)
Use its domain separation and invariants:
- Sport → League → Event/Match → Market → Selection → Price.
- Price observations are immutable; a changed price is a new observation.
- A wager leg stores the exact odds and selection snapshot accepted at placement time.
- Wallet balances are derived from an append-only double-entry ledger, never edited as a mutable balance field.
- Wager, leg, settlement and ledger transitions are explicit and auditable.
- Catalogue snapshots and live price deltas are separate responsibilities.

Do not copy its TimescaleDB/Kafka/Redis/Go deployment wholesale into the current static GitHub Pages + Supabase project. Supabase Postgres, Edge Functions and Realtime are the target adaptation unless a measured scale requirement justifies a separate service.

### OpenBookie Sportbook (feature-gap reference)
Use the prediction-pool concepts, not its Rails 3.2 implementation:
- Pools/competitions grouping users around a tournament or event.
- A user's prediction/tip for a specific match, unique per user and pool.
- Round-based and total points, ranking positions and tie-aware standings.
- Pool membership, pool owner/manager, public/private and locked/fixed competition states.
- Admin workflows for importing/updating fixtures and quotes, with validation and an audit trail.

OpenBookie's score-prediction pools are a distinct optional game mode. They must not be confused with sportsbook market wagers or share their settlement rules.

## Target domain model

### Sports catalogue
- sports
- competitions
- seasons
- teams
- matches
- markets
- selections
- price_observations (append-only)
- sport_market_templates

Keep stable external provider IDs separate from Marine internal IDs. Store source, observed_at and received_at independently. Never manufacture a provider price when no valid source/model output exists; clearly label any synthetic/demo price as simulated.

### Virtual sportsbook
- wagers
- wager_legs
- wager_status_history
- ledger_transactions
- ledger_entries
- wallet_limits (simulation safety limits)
- settlement_jobs / settlement_results

Rules:
1. A placement operation validates the authenticated user, active account policy, market status, selection status, price freshness and available virtual balance server-side.
2. One transaction debits the stake and creates the wager plus all legs atomically.
3. Each leg snapshots selection, market, match, decimal odds and line at placement.
4. A parlay's displayed combined odds are derived from its accepted legs; never silently rewrite accepted odds after a price update.
5. Settlement is idempotent and uses a unique settlement key. Re-running it cannot credit twice.
6. Voids/pushes/refunds are ledger movements, not direct balance edits.
7. Balance is derived from ledger entries; browser code cannot write balances or ledger rows.
8. Duplicate legs are rejected by a canonical key. Same-match multiple distinct selections remain allowed only where the product rules permit them; exact duplicate selection IDs are always rejected.

### OpenBookie-inspired prediction pools
Add as a separate module:
- prediction_pools: owner, event/competition, title, visibility, status, lock_at, scoring_rule_version.
- prediction_pool_members: pool_id, user_id, joined_at, role; unique(pool_id,user_id).
- match_predictions: pool_id, user_id, match_id, predicted_home_score, predicted_away_score, submitted_at; unique(pool_id,user_id,match_id).
- prediction_rounds: pool_id, round key, start/end and lock state.
- prediction_points: pool_id, user_id, round_id, match_id, points, calculation_version; unique(pool_id,user_id,match_id,calculation_version).
- prediction_standings: preferably a view/materialized view derived from points, not user-editable totals.
- prediction_audit: changes to predictions, locks, scoring and administrator overrides.

Scoring must be versioned and deterministic. A prediction becomes immutable at the configured lock time. Corrections to final match results trigger a controlled recalculation with an audit record, not a silent edit. Pool points never become wallet credits unless a future, separately approved simulation rule explicitly defines that conversion.

## Roles and virtual-credit policy

Retain Marine's existing role model:
- ADMIN may grant virtual credits to DISTRIBUTOR and administer platform configuration.
- DISTRIBUTOR may grant virtual credits only to linked USER accounts.
- USER cannot transfer, grant, or edit credits.
- New accounts start with exactly zero credits; no automatic signup bonus.
- A player cannot be reassigned to a different distributor after initial assignment; a new account is required.
- Inactive accounts may authenticate if that is the existing policy, but inactive status blocks restricted operations.
- All grants, stakes, payouts, voids, adjustments and reversals must be ledger-backed and audited.

## Supabase implementation constraints

Before writing an executable migration, inspect the live schema and current policies. The current Git repository contains browser files and a README describing Supabase, but does not contain the authoritative Supabase migration history. Therefore this branch intentionally does not guess foreign keys or replace live tables.

Implementation should use:
- SQL functions / Edge Functions for atomic wallet, wager, settlement and prediction writes.
- RLS on every user-owned table; users can read only their own private records and permitted pool data.
- No client-side direct INSERT/UPDATE/DELETE on ledger, balances, settlement state, role assignments or audit records.
- Unique constraints and transaction-level locking to prevent duplicate placements and double settlement.
- Service-role credentials only in server-side Edge Functions, never in browser JavaScript.
- Realtime for permitted live match/market updates; REST initial snapshot plus ordered updates, with stale/sequence checks.

## Delivery sequence

1. Inspect the current Supabase schema, RLS policies, Edge Functions and deployed frontend calls. Record actual names and signatures before changing anything.
2. Produce a compatibility map from existing tables to the target domain; identify existing functionality to preserve.
3. Add only missing, additive SQL migrations on a feature branch. Do not rename/drop existing production tables.
4. Implement atomic wallet and wager placement/settlement functions; preserve the zero-starting-balance and distributor rules.
5. Add the separate prediction-pool module and scoring functions inspired by OpenBookie.
6. Connect UI screens only after backend authorization and idempotency tests pass.
7. Run SQL tests, Edge Function tests, browser tests and GitHub Actions. Verify the deployed site and report the exact commit and deployment URL.

## Required acceptance tests

- New profile balance is zero and there is no signup credit grant.
- ADMIN → DISTRIBUTOR grant succeeds; ADMIN → USER and USER → USER grants are rejected unless explicitly defined by a separate admin workflow.
- DISTRIBUTOR → linked USER grant succeeds; grant to an unlinked or another distributor's user is rejected.
- USER cannot update profile role, distributor_id, wallet or ledger.
- Concurrent wager placements cannot overspend the same virtual balance.
- Repeated settlement messages cannot pay twice.
- Every ledger transaction balances to zero across its entries.
- A placed leg retains its accepted odds when market prices later change.
- Exact duplicate selections in a slip are rejected; distinct selections from the same match follow configured rules.
- Prediction submission is unique per user/pool/match and rejected after lock.
- Pool points and standings are deterministic, versioned and isolated from wallet credits.
- RLS tests cover anonymous, USER, DISTRIBUTOR and ADMIN sessions.

## Current status

- The live `MARINE-BET-PRO` database was inspected before changes.
- An additive migration has been applied: immutable market price history plus the OpenBookie-inspired prediction-pool tables and server-side RPCs.
- Verification confirmed all six new tables have RLS enabled.
- A rollback-only integration test exercised pool creation, joining, prediction submission, match scoring and repeated scoring without duplicate points.
- A rollback-only test confirmed the price-history trigger records both initial and changed selection prices.
- The existing security advisor still reports four pre-existing warnings on unrelated public admin/game-wallet functions and one mutable search-path warning on an existing casino helper. No new warning was reported for the added private-schema functions.
- Added `pools.html`, `pools.css` and `pools.js` on this feature branch, with create/join pool, invitation-code, match prediction and standings flows. Added a navigation entry from the sports homepage.
- The public-pool join flow was added; authenticated RLS/RPC integration passed in a rollback-only SQL test using a public pool and a future fixture.
- Added a double-entry wallet ledger with player wallet accounts, a virtual issuance counter-account, append-only transactions/entries, RLS read scoping and a balance view.
- Imported existing `wallet_transactions` into the ledger and reconciled only the residual as opening balance. Existing `profiles.demo_credits` values were not changed.
- Verified all 5 current profiles have ledger accounts, 0 balance mismatches, and all 7 imported ledger transactions balance to zero. A rollback-only balance-change test also passed.
- The frontend is still on the feature branch until the pull request is merged. A full graphical browser walkthrough is not available in this execution, so the UI was checked through schema/RPC and RLS integration rather than claiming a visual browser test.
