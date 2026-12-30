# VayuDrishti setup for the existing Supabase project

Unzip the kit into the local checkout in a folder named Kit. Open that checkout in Freebuff and paste the entire VayuDrishti-Freebuff.md as one message. The kit is an implementation brief, database upgrade and helper code. The new pages and endpoints still need implementation.

## Run order

1. Confirm the project in Supabase Dashboard. Make a backup and rehearse in a disposable staging project. In SQL Editor → New query, run each numbered file separately. Start with 000-check-only.sql. This is read-only. The existing project should have the repo's migrations 000 through 006, UUID profiles and incidents, a version column, claim_token_hash and the listed RPCs. If a prerequisite is missing, reconcile migration history before proceeding. A missing case_evidence table is covered by 007. Missing buckets are handled below. Never paste this whole folder into a migration runner.
2. For the current upload path, run 007_evidence.sql. It keeps evidence metadata server-only. If another client directly selects case_evidence, move that call to the authorized API before applying. A conflicting existing table requires review. The SQL intentionally avoids guessing field conversions.
3. In Supabase → Storage → New bucket, create **case-evidence** and **officer-ids**. Keep both private. Allow image/jpeg, image/png, image/webp and application/pdf. Set limits of 10 MiB and 5 MiB respectively. The regular photo picker accepts only the three image types. If the buckets already exist, inspect settings and existing storage policies before changing them. Do not add public policies. Keep the current bucket name for existing files if customized. The preflight and postflight look for the default names. Supabase recommends management via Dashboard or Storage API. The metadata migration cannot create an upload UI or fix auth.
4. For the new release run 008_features.sql then 009_workflows.sql after Freebuff checks compatibility. These create backend tables and server RPCs. They do not publish a new UI or grant officer status to existing users. Policies and routing rules need configuration. On an existing database confirm the proposed 007–010 numbers are unused.
5. In staging run 010_activate_proof.sql with the new app, then 011_check_only.sql. Activate 010 on the real project only after the proof flow is deployed and verified. It prevents the old Close action from succeeding without verified proof. Until activation, old closure paths must be blocked by the new backend. Review any pending legacy cases before cutover. For rollback restore the matching tested app and database backup or prepare a reviewed forward repair. Avoid dropping tables or discarding proof records.
6. Optional admin provisioning uses bootstrap-admin.sql. Create each trusted account in Auth first and confirm its email. Copy its Authentication → Users UUID and confirmed email into the two placeholders in a private SQL Editor query. Run once per trusted resident to make that account admin. Check the role and sign in again. This changes privileges. Never use public demo accounts, share admin passwords or commit a filled template. Use a first trusted admin to configure real departments, jurisdiction codes, response targets and senior contacts. Reconcile existing officers manually.
7. Optional demo-only.sql belongs exclusively on a second demo project. Use a separate private case-evidence bucket in that project for demo assets and distinct demo server credentials. The new code must consume the demo store. Never run a demo seed against real tables.

For a brand new disposable staging project use the checkout's original base migration files in this order before 007. Run them before exposing the project to users. Never re-run this whole list blindly on your existing project.

- 000_base_schema.sql
- 001_fix_rls_and_atomic_rpcs.sql
- 002_ecosignal_integration.sql
- 003_compatibility_fixes.sql
- 004_consolidate_rpcs.sql
- 005_atomic_incident_patch.sql
- 006_security_rls_lockdown.sql

Use the repository preflight/postflight files as checks. The base schema does not populate station readings. Import approved data separately and label its dates and source.

## App settings

Set these in .env.local and the corresponding deployment environment. Restart local development or redeploy after changes. Keep all server keys private. Use keys from the same project. Never send real key values to the coding agent or commit them.

| Variable | Purpose |
|---|---|
| NEXT_PUBLIC_SUPABASE_URL | Hosted project URL |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Browser publishable key. Check for an older NEXT_PUBLIC_SUPABASE_ANON_KEY pointing elsewhere. |
| SUPABASE_SERVICE_ROLE_KEY | Server-only Supabase backend key for the existing admin client |
| SUPABASE_EVIDENCE_BUCKET | case-evidence unless already customized |
| DEMO_SESSION_SECRET, DEMO_RESET_SECRET | Independent random server secrets, at least 32 characters each |
| OPENROUTER_API_KEY, OPENROUTER_MODEL | Existing primary chat configuration. Select a model available to your account. |
| HF_TOKEN, HF_MODEL | Optional Hugging Face fallback if supported |
| TAVILY_API_KEY | Optional official source discovery after integration. PIB RSS itself has no key. |
| GEOAPIFY_API_KEY | Existing geocoding service |
| DEMO_SUPABASE_URL, DEMO_SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VISION_MODEL | Proposed new server settings. Freebuff must wire and document them. |

## Optional scripts

Dashboard users can skip the storage script. The automatic alternative uses Node 22+ in the app root with installed Supabase JS. It creates missing buckets only. Review permissions and limits on existing ones manually. Replace PROJECT_REF with the first part of your hosted Supabase hostname.

    node --env-file=.env.local Kit/setup-storage.mjs
    node --env-file=.env.local Kit/setup-storage.mjs --apply --project=PROJECT_REF

After 008, a real PIB archive release can initialize the bulletin table. The following official release is from 24 July 2025. It is an archive entry, not today's news. Use Node 22+ with cheerio and @supabase/supabase-js installed at the app root. Freebuff should integrate these dependencies. Preview, compare with the source, then repeat with --apply. You may substitute another verified relevant PIB PressReleasePage link.

    node --env-file=.env.local Kit/verify-bulletin.mjs "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2147751&lang=2&reg=48"
    node --env-file=.env.local Kit/verify-bulletin.mjs "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2147751&lang=2&reg=48" --apply --project=PROJECT_REF

The importer stops if it cannot validate markup, topic or timestamp. Government websites can change formatting or block automated traffic. The existing /api/news route must be updated to read vd_bulletins. A key alone will not make the current route use that table.

## Check an upload in five minutes

Use a real signed-in resident, submit a small JPEG under 1 MB on a report you own, then inspect the browser Network entry for POST /api/evidence and open the saved photo from the case after refreshing. A successful current upload returns 201. Check both Storage and case_evidence. Test with dummy evidence only.

| Observation | Where to look |
|---|---|
| No file picker | Current guest and demo paths disable it |
| No request after picking | Current upload starts after successful report submission |
| 400 | Check file format, size, bytes, multipart fields and case ID |
| 401 or 403 | Check refreshed session and ownership |
| 413 | Body rejected before the route. Compress or use the signed direct path. |
| 503 STORAGE_ERROR | Check bucket, project, MIME and size settings, quotas and server key |
| Metadata error or object disappears | Check table, grants and database logs. The route removes the object if its metadata write fails. |
| Download fails | Check current role, bucket, stored path and fresh signed URL |

## What was tested

The repo's supplied 000–006 and the kit's numbered SQL were run locally with PGlite PostgreSQL using stand-ins for Supabase Auth, roles and bucket metadata. The kit's numbered files ran twice. Local fixture tests covered admin approval, suspension, blocked direct closure, resident dispute, subsequent proof and confirmation, quota and selected access grants. The demo schema and a substituted bootstrap template were also exercised. Five matching and comparison tests passed with Node 24 using node --test Kit/logic.test.mjs. Script checks used mocked storage and parser inputs. No live keys, storage, deployment, real-provider inference, scheduled worker, migration on your project or browser journey was tested here.

References

- https://supabase.com/docs/guides/storage/schema/design
- https://supabase.com/docs/guides/storage/buckets/creating-buckets
- https://vercel.com/docs/functions/limitations
- https://www.pib.gov.in/PressReleasePage.aspx?PRID=2147751&lang=2&reg=48
