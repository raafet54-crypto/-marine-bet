# Authentication and database hardening checklist

This document records settings that must be reviewed before release. It does not change the connected Supabase project.

## Leaked-password protection

The setting is managed in Supabase Auth configuration, not by a PostgreSQL migration. In the Supabase dashboard, open Authentication settings and locate password security / leaked password protection. Enable it only after checking the current Auth configuration and testing the signup/password-change experience in the isolated project. Never place service-role keys or user passwords in repository files or logs.

## SECURITY DEFINER functions

For every SECURITY DEFINER function in exposed schemas:

- confirm the function body performs its own caller and role authorization
- set a fixed search_path (prefer an empty path and schema-qualified references)
- revoke EXECUTE from PUBLIC and anon
- grant EXECUTE only to the role required by the actual caller
- confirm the frontend does not depend on a grant that is being removed
- add negative tests for USER, DISTRIBUTOR, anon and cross-account access

Do not revoke authenticated execution blindly: first trace every browser and Edge Function call path. Service-role calls bypass RLS and must remain server-side.

## Mutable search_path

Review `public.casino_normalize_game_name` from the actual database definition before changing it. Determine every referenced function, operator and relation. Then set a fixed search_path and qualify dependencies. Do not guess a replacement function body from its name.

## Release evidence

A security change is not complete until all of the following are recorded:

- migration applied to disposable local database
- SQL regression tests pass
- role-based negative tests pass
- Edge Function integration tests pass
- GitHub Actions run is completed successfully
- production change has a separate reviewed migration and explicit approval

No production Auth setting or database privilege was changed as part of this checklist.
