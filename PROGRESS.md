# VayuDrishti Master Fix Progress

Tracks phase-by-phase progress so any session can resume cleanly.

## Baseline
- `lib/db.ts`: PRESENT and committed in Git (`git ls-files lib/db.ts`).
- `npm test`: **19/19** `node:test` unit tests PASS + **14/14** `verify-integration.ts` checks PASS.
- `npm run typecheck`: running baseline check.

## Completed Phases
- [ ] **Phase 6B.1** — Security SQL lockdown (`006_security_rls_lockdown.sql`, remove root SQL files, harden `prevent_role_self_escalation`). *In progress.*
- [ ] **Phase 1** — Priority sort newest-first + `New` tab + polling, visible Resident/Officer login switch + admin officer script, guest claim token flow, photo retry/disabled states, Supabase demo SQL/seed/env docs.
- [ ] **Phase 2** — Background case refetch without skeleton wipe, `CaseView` readings/evidence sync, `StatusControl` `onConflictRefresh` via `lib/api.ts`, single-source URL sync in `OfficerQueueView`, pre-close blocker checklist.
- [ ] **Phase 3** — Officer map plots active incidents (priority colour, category shape, cluster/popups, layer toggles, unmapped cases list) via officer-only endpoint.
- [ ] **Phase 4** — Rewrite `lib/pdf.ts` with Unicode Devanagari + Latin layout measurement, wrapping, repeating headers, `Page X of Y`, resident internal-note redaction, demo `"Sample"` watermark.
- [ ] **Phase 5** — `next/font` Cormorant Garamond + DM Sans (+ Devanagari fallback), strict >=12px type scale, cleaner editorial hairline layout, compact KPI summary row, 14px/44px login links.
- [ ] **Phase 6 + 6B.2–6B.6** — Remove `demo-stn-` readings bypass, fix `/api/chat` auth + server-side case context, rate-limit `/api/incidents/[id]/track` + hide demo IDs from guests, scope task `PATCH` by `incidentId` + notification `try/catch` + 400 on bad JSON, security headers, `error.tsx` / `not-found.tsx` / `loading.tsx`, distinguish news unavailable vs empty.
- [ ] **Phase 7** — Verification suite, build checks, and honest final table.

## Next
Finish Phase 6B.1 → verify `typecheck` + `test` + `build` → commit → proceed to Phase 1.
