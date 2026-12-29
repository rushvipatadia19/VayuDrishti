# VayuDrishti Master Fix Progress

Tracks phase-by-phase progress so any session can resume cleanly.

## Baseline
- `lib/db.ts`: PRESENT and committed in Git (`git ls-files lib/db.ts`).
- Baseline `npm run typecheck`: PASS (`exit 0`).
- Baseline `npm test`: **19/19** `node:test` unit tests PASS + **14/14** `verify-integration.ts` checks PASS.
- Baseline `npm run build`: PASS (`exit 0`).

## Completed Phases
- [x] **Phase 6B.1** — Security SQL lockdown committed as `7453c2c` (`006_security_rls_lockdown.sql` with fixed `search_path`, `is_staff_user()`, strict RLS policies, `is_demo` & `claim_token_hash` columns; deleted unsafe root `supabase-rbac-migration.sql` & `supabase-incident-research-migration.sql`).
- [x] **Phase 1** — Newest-first priority sort within tiers (`lib/priority.ts`), `New` tab (`open` + unassigned) + `newCount`, visible Resident/Officer portal switch on `/login` with passwordless `"Try resident demo"` / `"Try officer demo"` buttons (no passwords exported in `lib/demo/constants.ts`, server-side env vars in `lib/demo/auth.ts`), admin CLI `scripts/manage-officers.mjs`, guest pre-submit warning + one-time SHA-256 claim token endpoint (`POST /api/incidents/[id]/claim`), upfront disabled photo upload for guest/demo + `Retry photo upload` on saved `receipt.id`.
- [x] **Phase 2** — Background case refetch in `app/cases/[id]/page.tsx` keeping `CaseView` mounted, `readings`/`evidence` synced from props, `flagSaving` disabled states, `StatusControl` using `lib/api.ts` + `onConflictRefresh` + pre-close blocker list, single-source URL truth + AbortController + focus/30s silent refresh + page clamping in `OfficerQueueView.tsx`.
- [x] **Phase 3** — Officer-only unpaginated `GET /api/officer/map` endpoint, active incident markers (priority-coloured, category-coded, safe popup linking to `/cases/[id]`) + layer toggles + category filter in `IndiaMap.tsx`, unmapped cases list + compact single-row KPI bar in `OfficerOverview.tsx`.
- [x] **Phase 4** — Rewrote `lib/pdf.ts`: measures every text block before drawing boxes, full description wrapping, repeating table headers, `Page X of Y`, resident internal-note redaction, signed evidence URL callback, demo `"SAMPLE"` watermark, optional `/fonts/NotoSansDevanagari-Regular.ttf` loader with ASCII-safe fallback.
- [x] **Phase 5** — Loaded `DM_Sans`, `Cormorant_Garamond`, and `Noto_Sans_Devanagari` via `next/font/google` in `app/layout.tsx` (removed inline Georgia/system-ui overrides), mapped in `tailwind.config.js` & `globals.css`, swept sub-12px classes to `text-xs` (12px), enlarged `/login` controls to `>=14px` / `44px` tap targets, removed developer text from demo banner & officer overview.
- [x] **Phase 6 + 6B.2–6B.6** — Removed `demo-stn-*` readings bypass, removed public `demo-case-*` tracking leak + added rate limiting, returned persisted demo research in `GET /api/incidents/[id]`, removed 25-item cap in demo `GET /api/incidents`, scoped task `PATCH` by `incidentId` + `taskId`, added `try/catch` + strict `400` JSON checks to `/api/notifications`, gated `/api/chat` on auth + server-side case context lookup, distinguished PIB feed unavailable vs empty on `/updates`, added matching `app/error.tsx`, `app/not-found.tsx`, and `app/loading.tsx`.

## Verification (Phase 7)
- `npm run typecheck`, `npm test`, `npm run build`, and live production API/security smoke checks verified locally (see final summary).
- External / manual steps remaining: apply migrations `000`–`006` on hosted Supabase, configure `DEMO_SUPABASE_*` + `DEMO_RESIDENT_PASSWORD` + `DEMO_OFFICER_PASSWORD` for Supabase-backed demo mode (1.1), optionally add `public/fonts/NotoSansDevanagari-Regular.ttf` for native Devanagari PDF glyphs, configure distributed rate limiter (Upstash/Redis), and run Playwright E2E against a test database.
