# Repository audit — rebuild/clean-foundation

Audit date: 2026-12-28
Scope: static repository inspection only. No production database or live deployment changes.

## Confirmed repository facts
- The branch is a static HTML/CSS/JavaScript site deployed separately from this branch through the existing Pages workflow.
- There is no root `package.json` and no root `LICENSE` file in the inspected branch tree.
- An orphan `src/main.tsx` exists, but its imports (`./App` and `./style.css`) are absent from the inspected `src` tree; no build configuration or dependency manifest exists. It is not a functioning React application and is not part of the current Pages runtime.
- Main surfaces are `index.html` + `app.js`, `admin.html` + `admin.js`, `casino.html` + `casino.js`.
- Supabase JS is imported from esm.sh in browser modules. A public/publishable key is embedded in browser code; this is expected to be public, but security must rely on RLS and server-side authorization, never key secrecy.
- Admin UI checks the signed-in profile role before rendering the dashboard. This is a UI gate, not proof of database authorization.
- Casino UI invokes the `virtual-game-play` Edge Function for Roulette and Crash. Client code does not establish atomicity, replay protection, or ledger correctness.
- README documents FreeDemo.Games as pending publisher approval, token, and domain allowlisting; it must remain unavailable until those conditions and the wallet integration are verified.
- CI workflow `Rebuild quality checks` completed successfully on commit `1b6188dc5a44b4ae5c2eeca0d85538dfca4bc6a4` (run 52343880476). This is static quality validation only.

## Risks / gaps to close
1. Licensing: no project-level license is present. Do not label the repository as open source or redistribute third-party assets until ownership and license terms are established.
2. Dependency governance: no package manifest/lockfile is present. Browser imports are remote and version range `@supabase/supabase-js@2` is not pinned to an exact release.
3. Authorization: inspect every RLS policy, RPC, and Edge Function for role checks, ownership checks, and denial-by-default behavior.
4. Wallet correctness: test atomic debit/credit, idempotency keys, concurrency, insufficient balance, rollback, and immutable audit entries on an isolated test environment.
5. Admin behavior: verify server-side ADMIN-only operations; UI visibility is not a security boundary.
6. Sports integrity: distinguish sourced fixtures/results from simulated markets/odds. Never present modelled/demo odds as sourced real odds.
7. Deployment safety: do not merge this branch into main or change the live Supabase project until isolated tests pass and the owner explicitly approves.

## Next sequence
- Inventory all SQL migrations, RLS policies, RPCs, and Edge Functions.
- Audit each server-side privileged action and wallet path.
- Identify and document every third-party runtime dependency and asset license.
- Choose a maintainable frontend architecture only after the existing backend contracts are mapped.
- Add isolated automated tests before changing production behavior.

## Explicit non-actions
- No changes to the live GitHub Pages deployment.
- No Supabase schema, data, secrets, or function changes.
- No provider activation, external game embedding, or real-money capability.
