# MARINE BET — Open-source rebuild plan

Status: foundation planning on `rebuild/clean-foundation`.
Operating mode: non-commercial, virtual-credit demonstration only.

## Non-negotiable product rules

- No real-money deposits, withdrawals, payment rails, or financial wagering.
- Every new player starts with a zero virtual balance; no automatic registration bonuses.
- ADMIN may allocate virtual credits to DISTRIBUTOR; DISTRIBUTOR may allocate to USER; USER cannot transfer credits.
- A player's distributor assignment is immutable after creation. A different distributor requires a new player account.
- Inactive accounts may authenticate, but sensitive operations are denied according to role and status.
- All wallet changes are server-authoritative, atomic, idempotent, and auditable.
- Sports is the first section. Never fabricate fixtures, results, odds, provider approvals, or game availability.
- Preserve the current production site and existing Supabase project until the replacement passes acceptance tests and the owner explicitly approves migration.

## Architecture direction

Prefer a modular, self-hostable stack with permissive licenses where practical:

1. **Web application:** retain a lightweight responsive web client for the first milestone; evaluate a TypeScript application framework only after inspecting existing code and deployment constraints.
2. **Backend and identity:** use the existing Supabase project only as a reference during the rebuild. Do not mutate it during foundation work. A separate development project is required before schema or auth integration tests.
3. **Sports data:** build provider adapters behind a normalized internal schema. Use only documented sources whose terms allow the intended non-commercial demonstration. Keep provider data provenance and timestamps. If no permitted live feed is available, show a clearly labeled empty state or controlled fixtures in a local test environment—not invented live events.
4. **Odds and markets:** virtual simulation only. Keep simulated prices visibly labeled and separate from provider-sourced facts.
5. **Wallet:** implement a ledger-first virtual-credit service. Balance is derived from immutable ledger entries; enforce idempotency keys, transaction boundaries, role checks, and audit records server-side.
6. **Casino:** build original demo games only after wallet integrity is proven. External game catalogues and embeds remain disabled unless the publisher explicitly permits this use and integration.
7. **Deployment:** CI checks, preview deployment, accessibility and security checks before any production promotion.

## Proposed delivery sequence

### Phase 0 — Repository and license audit
- Inventory the current branch, pages, scripts, database references, functions, and workflows.
- Identify dependencies and their exact licenses.
- Record provider terms, attribution requirements, rate limits, and whether redistribution/embedding is permitted.
- Keep all changes on this branch.

### Phase 1 — Stable application foundation
- Define app modules, environment configuration, error handling, logging, and responsive design tokens.
- Add automated checks for broken links, syntax, and static assets.
- Ensure no secrets are committed and no credentials are exposed to the browser.

### Phase 2 — Sports core
- Normalize sports, competitions, teams, fixtures, event status, scores, and markets.
- Add source provenance, last-updated timestamps, stale-data handling, and provider health.
- Build pre-match/live filters and expandable market groups.
- Never synthesize live results or imply simulated odds are real.

### Phase 3 — Identity, roles, and virtual wallet
- Implement ADMIN / DISTRIBUTOR / USER authorization on the server.
- Enforce zero initial balance and the one-way allocation chain.
- Make wallet transactions atomic, idempotent, and immutable.
- Add audit trail and tests for unauthorized and inactive accounts.

### Phase 4 — Original virtual games
- Add original Roulette and Crash demo modes with deterministic test hooks.
- Validate wallet debit/credit consistency and replay protection.
- Add other original games only after security review.
- Keep third-party Slots and Live Casino disabled until written permission and working integration are verified.

### Phase 5 — Administration and quality
- Admin dashboards for users, distributors, balances, audit logs, data-source health, and game availability.
- Regression, authorization, RLS, wallet, mobile, and accessibility testing.
- Publish a preview and acceptance report before considering migration.

## Release gates

A phase is not complete until its code is committed, automated checks pass, the preview is inspected, and limitations are documented. A green deployment alone does not prove business logic or security correctness.

## Explicitly out of scope

- Real-money functionality of any kind.
- Fake live matches, fake odds, fabricated provider integrations, or unverified game catalogues.
- Importing or changing production user balances before an approved migration plan.
- Deleting the old site, old Supabase project, or existing data during the rebuild.
