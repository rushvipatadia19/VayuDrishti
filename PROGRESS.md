# VayuDrishti Progress

Current implementation round: **Final Demo Reliability & Polish (Items 1–8)**.
Repository used for this work: `C:/Users/ruchi/OneDrive/hackops2` (branch `main`).

## Latest verification
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit 0).
- `npm test`: **PASS** — **26/26** `node:test` unit tests + **14/14** `verify-integration.ts` regression checks.
- **Done this round:**
  - **Item 2 (Stuck `action_taken` cases):** Added `supabase/migrations/012_admin_verify_and_jobs.sql` with configurable `vd_settings.admin_verify_wait_days` (default `7`), updated `vd_resolution` to allow `admin_verified` after wait with required reason, blocked self-approval (`SELF_APPROVAL_NOT_ALLOWED`), and labeled events/notifications `"Verified by admin"`.
  - **Item 3 (Admin & officer verification):** Added idempotent `scripts/seed-admins.mjs` (3 admin slots from server-only env vars, zero hardcoded passwords/logs), updated `/apply-officer` sign-in link to `/login?next=/apply-officer`, added `purgeExpiredOfficerCards()` in `lib/vd.ts` called by `/api/admin/jobs/run`.
  - **Item 4 (Hindi/Marathi PDF shaping):** Added `lib/printReport.ts` print-styled HTML report using native browser Indic text shaping (`"क्षेत्र में धूल की शिकायत, ₹, µg/m³"`), resident privacy redaction, and demo `SAMPLE` watermark; wired into `CaseView.tsx`.
  - **Item 5 (Scheduler):** Added `vercel.json` cron (`0 3 * * *` → `GET /api/admin/jobs/run`), added `GET` handler alongside `POST` in `app/api/admin/jobs/run/route.ts`, and added **Run jobs now** button to `/admin`.
  - **Item 6 (Typography):** Swept remaining sub-12px classes (`text-[9|10|10.5|11]px`) to `text-xs` (12px).
  - **Item 7 (Dependencies):** Fixed `dompurify` and `postcss-selector-parser` via `npm audit fix --omit=dev` (restored devDeps via `npm install`). `postcss@8.5.35` remains flagged (outside Tailwind 3 range).
- **Still open / requires live Supabase or decisions:**
  - Item 1: Separate demo Supabase project (`DEMO_SUPABASE_URL`, `DEMO_SUPABASE_SERVICE_ROLE_KEY`) + real seeded accounts + removal of `lib/demo/store.ts` branches.
  - Item 2: Apply `supabase/migrations/012_admin_verify_and_jobs.sql` on hosted Supabase.
  - Item 3: Run `scripts/seed-admins.mjs` with server-only env vars; approve & seed department names in `/admin`.
  - Item 4 & 6: Browser visual inspection of rendered Devanagari print PDF and 1440px/380px screens.
  - Item 7: `listOfficerQueue` Supabase 1000-row range pagination loop & `postcss` major override.
  - Item 8: Live end-to-end verification with real Supabase accounts, >4 MB upload, watchlists, chat replies, voice input (`en-IN`/`hi-IN`/`mr-IN`), and anon-key RLS probe.

---

Current implementation round (previous): **Kit/VayuDrishti-Freebuff.md Phases 1–6** (Freebuff integration).
Repository used for this work: `C:/Users/ruchi/OneDrive/hackops2` (branch `main`). The workspace `C:/Users/ruchi/Downloads/hackops` only contains the Kit and unrelated files.

## Latest verification (Freebuff Kit round)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit 0).
- `npm test`: **PASS** — **24/24** `node:test` unit tests (19 existing + 5 environment-logic) + **14/14** `verify-integration.ts` regression checks; `Kit/logic.test.mjs` also copied test included in `lib/__tests__/environment-logic.test.ts`.
- `npm run build`: **PASS** (exit 0), all routes compiled (`/map`, `/admin`, `/apply-officer`, `/analytics`, `/api/**`).
- Dev server smoke test on `http://127.0.0.1:3117` (Next dev): pages `/`, `/login`, `/map`, `/updates`, `/analytics`, `/admin`, `/apply-officer`, `/cases`, `/notifications` returned **200**.
- API smoke: `/api/health` 200; `/api/news` 200; `/api/map/public` 200; `/api/analytics/public` 200; `/api/incidents` 200; unauthenticated `/api/watchlists`, `/api/admin/departments`, `/api/officer/map`, `/api/evidence/intent`, `/api/chat` POST, `/api/admin/jobs/run` POST all rejected (401) as expected; `/api/incidents/similar` GET rejected 405 (POST only).
- Demo sessions: resident demo cookie → `/api/notifications` 200, `/api/analytics/public` 200, `/api/map/public` 200, `/api/incidents/similar` POST 200, `/api/admin/departments` 401 (not admin); officer demo cookie → `/api/officer/map` 200 with demo incidents, `/api/admin/departments` 401.
- Assistant: POST `/api/chat` with demo resident cookie returned the factual unavailable fallback (`fallback:true, unavailable:true, errorCode:"ABORTED"` from provider timeout) — **real provider response and real-user thread memory not verified** (provider call aborted after timeout; no real test account available).
- **Not tested in a browser / not runtime-verified:** actual file upload to hosted Supabase Storage (signed intent/finalize/multipart), officer application → admin approval flow, resolution submit/confirm/dispute/admin_verified/withdraw UI, field inspection form submission, watchlists/alerts UI, photo vision assistance (no `VISION_MODEL` set), voice input (needs browser mic), offline service worker/draft replay, officer case brief UI with live records, public map cell aggregation with ≥3 located cases, admin dashboard actions, cron job execution (needs admin or `CRON_SECRET`).

## Phase status (Kit brief)

### Phase 1 — Data, storage, reporting, identity
- [x] SQL copied: `supabase/migrations/007_vd_evidence.sql`, `008_vd_features.sql`, `009_vd_workflows.sql`, `010_vd_activate_proof.sql` (documented, **not applied**), `011_vd_check_only.sql`.
- [x] Hosted schema verified read-only: 007–009 tables/columns and private buckets `case-evidence` (10 MiB) and `officer-ids` (5 MiB) exist; no departments/admins/bulletins seeded.
- [x] Evidence validation module `lib/evidence.ts`: magic-byte type check, dimension limits, pure-JS EXIF/XMP/text strip for JPEG/PNG/WebP, PDF checks, size limits.
- [x] Upload flow: `app/api/evidence/route.ts` (multipart ≤4 MiB), `intent` + `finalize` (signed direct upload >4 MiB via private staging, idempotent via `vd_uploads`), purpose-aware storage paths, cleanup on failure; guest/demo local-only photo handling in `PhotoUpload`/`ReportForm`; retry and case-page `EvidenceUploader`.
- [x] Idempotent report submission (`submissionId` in `lib/schemas.ts`, `lib/db.ts`, `app/api/incidents/route.ts`); direct generic closure blocked in `updateIncidentFields`/demo store; closure only via `vd_resolution` RPC.
- [x] Official reporting integrity preserved (`lib/analysis.ts`, thresholds in code).
- [x] Officer verification: `/apply-officer` page + `POST /api/officer/apply` (ID card to private `officer-ids`, retention 180 days in policy); admin review routes `/api/admin/officer-requests`, `[id]`, `[id]/card`; `/admin` dashboard; `/login` Resident/Officer/Admin tabs.
- [x] Resident/guest/officer/admin policies in `lib/casePolicy.ts` and server checks in routes.
- [ ] **Pending manual:** apply `007`–`009` (already present on hosted project per audit; re-run on any new project), activate `010` manually after verification, run `bootstrap-admin.sql`, create departments, configure storage lifecycle/retention.
- [ ] **Not verified:** live upload/finalize/download authorization, officer apply/approve/sign-in cycle.

### Phase 2 — Map, bulletins, dashboards
- [x] Dedicated `/map` page (`app/map/page.tsx`, `components/map/EnvironmentalMap.tsx`) with search, layers, clustering, pagination, keyboard-accessible selection, opt-in locate, station/issue markers, tile-failure fallback; sidebar link for both roles; admin link for admins.
- [x] Public aggregation endpoint `/api/map/public` using `lib/map.ts` coarse cells + minimum group size; staff `/api/officer/map` rewritten (bbox, days/from/to, category, status, clusters, explicit pagination, complete totals, no 500 cap).
- [x] Bulletins: `app/api/news/route.ts` reads `vd_bulletins` first, safe multi-feed RSS fallback with native XML parse + allowlist config in `lib/bulletins.ts`, nullable original publication dates, no invented dates; `/api/admin/bulletins` CRUD; `/updates` and dashboard show bulletin date/source and distinguish unavailable vs empty.
- [x] Public accountability analytics `/api/analytics/public` (non-demo only, sparse ward suppression <3, administrative closures separated from confirmations, response/resolution medians, voluntary satisfaction, follow-up after dispute) + panel in `/analytics`.
- [x] Before/after comparison: `GET /api/incidents/[id]/impact` uses `comparePeriods` from `lib/environment-logic.ts` on verified matched series; shown in case resolution panel; returns explicit insufficient-data reason.
- [x] Bulletin feed verified live during smoke test: `/api/news` returned 1 genuine PIB environmental release (CAQM steering committee) after adding the required `reg=48` feed parameter; `publishedAt` stayed `null` because the PIB RSS item has no date. The item was cached to `vd_bulletins`.
- [ ] **Not verified:** simulated RSS outage fallback in browser; public map cells with real clustered data; bulletin admin publish in live DB.

### Phase 3 — Case lifecycle, resolution, duplicate/recurrence, watchlists, alerts
- [x] Resolution endpoints and logic in `lib/vd.ts` + `app/api/incidents/[id]/resolution/route.ts` (submit/confirmed/disputed/admin_verified/withdrawn, evidence version/ownership checks, exposure policy) wired into `CaseResolutionPanel` in `CaseView`.
- [x] Similar nearby duplicate/recurrence suggestions: `POST /api/incidents/similar` using `suggestLink` + versioned policy, wired into `ReportForm` ("Check for nearby duplicate…" with links).
- [x] Support/corroboration API `POST /api/incidents/[id]/support`; links, watchlists API `/api/watchlists`; inspections API `POST/GET /api/incidents/[id]/inspections` + `/cases/[id]/inspect` field form with consent-based GPS, checklist, private notes, optional instrument measurement, photo upload.
- [x] Jobs: `POST /api/admin/jobs/run` (admin or `CRON_SECRET` bearer) runs overdue response escalation, pending-resolution reminders and watchlist-match alerts with `vd_jobs` leases and `vd_alerts` dedupe; alerts merged into `/api/notifications` and mark-read.
- [ ] **Not verified:** end-to-end resolution state machine against live DB, watchlist job execution, exposure policy edge cases.

### Phase 4 — Vayu Assistant
- [x] `/api/chat` rewritten: auth via Supabase or demo session, per-user/min quotas, server-side read-only retrieval tools, real-user thread persistence (`vd_chat_threads`/`vd_chat_messages`), provider failover/timeout handling, factual unavailable fallback with retrieved facts, sources/followUps, language handling; client `VayuAssistant` with auth headers, threadId, stop/retry/continue, expand, sources, New chat.
- [ ] **Not verified:** real provider response quality, real-user thread memory persistence in live DB, concurrent request handling under load.

### Phase 5 — Officer AI assistance
- [x] `POST /api/incidents/[id]/brief`: typed sanitized evidence bundle, SHA-256 input fingerprint, cached `vd_assessments`, deterministic factual brief always returned, optional model narrative (rejected if it contains numbers not in bundle), standards sources; `CaseBriefPanel` in officer case view.
- [ ] **Not verified:** live DB caching path for assessments; model narrative path (provider timed out during chat test).

### Phase 6 — Voice, offline, demo isolation, docs
- [x] Voice reporting `components/report/VoiceInput.tsx`: capability detection, selectable language (en-IN/hi-IN/mr-IN), explicit consent/permission, visible recording/stop/cancel, editable transcript, manual fallback, never auto-submits; wired into `ReportForm`.
- [x] Offline: `public/sw.js` caches public shell assets only (never API/auth/RSC with auth); user-scoped local drafts `lib/offline/drafts.ts` with clear/delete, draft restore, online/offline status, idempotent `submissionId` retry; wired into `ReportForm`. Service worker registers only in production.
- [x] Demo isolation: demo uploads local-only, demo resolution panel shows explicit closure-blocked message, demo officer map uses demo store, alerts/notifications merged.
- [x] `.env.example` updated with `SUPABASE_EVIDENCE_BUCKET`, `CRON_SECRET`, `VISION_MODEL`, `MAP_MIN_GROUP_SIZE`, `CHAT_MAX_TOKENS`, `CHAT_TIMEOUT_MS`, `DEMO_SUPABASE_*`, `DEMO_RESET_SECRET`; `lib/env.ts` schema extended.
- [x] `AGENTS.md` reconciled with new architecture (see notes there).
- [ ] **Not verified:** service worker in production build/browser; offline replay in browser; real voice capture; demo workspace per-session isolation in hosted Supabase demo project (current demo uses file-backed shared `.demo-store` in non-production); demo reset TTS/cleanup.

## Blockers / manual steps
1. **No admin account exists yet** on hosted Supabase. Run `bootstrap-admin.sql` (from Kit) as owner, then sign in and configure departments in `/admin`.
2. **Migration 010 is not active.** After proof verification staging test, apply `010_vd_activate_proof.sql` manually (see its header).
3. **No real non-demo test account** was available, so authenticated resident/officer/admin workflows were only exercised through demo sessions and unauthorized checks.
4. **No `VISION_MODEL`** configured → photo assist returns `unavailable:true` by design; voice/offline need a browser to verify.
5. OpenRouter chat call timed out (`ABORTED`) in this environment during the smoke test; fallback worked. Check provider/network/model config before demoing assistant quality.
6. Demo mode is intentionally disabled in production (`isDemoMode()`); hosted demo accounts need `DEMO_MODE=true` in non-production or the separate demo project env vars.

## Previous round notes (kept)
- Baseline before this round: typecheck PASS, 19 unit tests + 14 regression checks PASS, build PASS.
- Earlier phases 1–6B (priority sort, login portal switch, guest claim token, CaseView background refresh, officer map, PDF rewrite, fonts, demo isolation, notifications validation, chat auth gating, PIB unavailable distinction, error/not-found/loading files) remain in place.
- External steps from that round still open: distributed rate limiter (currently Supabase RPC/local fallback), optional Noto Sans Devanagari font for PDF, Playwright E2E suite.
