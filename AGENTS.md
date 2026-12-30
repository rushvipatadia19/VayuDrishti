<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# VayuDrishti Project Rules

Read `docs/09_API_CONTRACT.md` and `lib/types.ts` before writing code. If a doc disagrees with `docs/09_API_CONTRACT.md` or `lib/types.ts`, the contract and types win.

## Project
VayuDrishti is an air-quality incident and compliance tool for India (PM2.5 / PM10). A user reports a concern, the app shows historical station readings (2015–2020 dataset, not live) and an India map, flags what is unusual, checks the 24-hour limit, explains the applicable standard and suggests a next step, and tracks the case from open to closed. Automated assessments support human review and are not official regulatory decisions.

## Stack
Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 3 (tokens in `tailwind.config.js`), Zod 4, Supabase (Postgres + Auth + private Storage buckets `case-evidence` and `officer-ids`) with `data/seed.json` and `.demo-store` as isolated demo fallback when `DEMO_MODE=true` in non-production, OpenRouter / Hugging Face Inference for explanations, chat, case briefs and optional `VISION_MODEL` photo assist, hand-written SVG charts, Leaflet (client-side only), jsPDF. Hosting: Vercel.

Feature tables `vd_*` are defined in `supabase/migrations/007_vd_evidence.sql` … `009_vd_workflows.sql`; `010_vd_activate_proof.sql` is intentionally not active until staging proof verification. `011_vd_check_only.sql` is read-only verification.

## Rules
1. `params`, `searchParams`, `cookies()`, `headers()` are async: `await` them.
2. `'use client'` only for hooks, events and browser APIs. Load the Leaflet map client-side only; use `CircleMarker`.
3. TypeScript strict, no `any`.
4. Every data component handles loading (`Skeleton`), error (`ErrorBanner` with retry), empty (`EmptyState`) and data.
5. All HTTP from components goes through `api()` / `useApi()` in `lib/`. Use relative URLs.
6. Backend = Route Handlers in `app/api/**/route.ts`. Responses use `ok()` / `fail()` from `lib/response.ts`. Validate every body with Zod `safeParse`.
7. Core incident data goes through `lib/db.ts`; feature tables (`vd_*`: evidence uploads, resolutions, inspections, watchlists/alerts, bulletins, assessments, chat threads, departments, officer requests, jobs) go through `lib/vd.ts`. Use the server-only service-role client (`lib/supabase/server.ts`) for writes after authorizing the caller. Never silently fall back to in-memory data in live mode.
8. **Compliance decisions are made in code (`lib/analysis.ts`), never by the model.** The model only explains, using facts computed by code. It must never supply or decide a threshold. Matching and before/after comparison use `lib/environment-logic.ts` (`suggestLink`, `comparePeriods`) with policy in `lib/casePolicy.ts`; map aggregation uses `lib/map.ts`; evidence validation/stripping uses `lib/evidence.ts`.
9. Secrets: `SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`, `HF_TOKEN`, `TAVILY_API_KEY`, `GEOAPIFY_API_KEY`, `CRON_SECRET`, `VISION_MODEL`, `DEMO_RESET_SECRET`, `DEMO_SUPABASE_SERVICE_ROLE_KEY` are server-side only, never `NEXT_PUBLIC_`. Never log secrets. Never send personal data or raw identity documents to the model.
10. Auth & RBAC: Supabase Auth with `resident`, `officer`, `admin` roles stored in `profiles`; officer signup requires admin approval (`vd_officer_requests`). Server routes enforce permissions using `getAuthenticatedUser(req)` / `getDemoOrAuthUser(req)`; demo sessions are only valid when `isDemoMode()` in non-production. Closure must go through `vd_resolution`; direct generic field updates cannot set `closed`.
11. Uploads: private Supabase Storage only. Validate magic bytes, strip metadata, 10 MiB limit; ≤4 MiB multipart via `/api/evidence`, >4 MiB signed intent/finalize. Guest and demo photos stay local-only until claimed/signed in. Never store real files in the demo store.
12. Tailwind tokens only where practical; avoid inline styles and raw hex in components. Use shared `Button`, `Card`, `Badge`, `EmptyState`, `ErrorBanner`.
13. Accessibility: labels on inputs, `aria-label` on icon buttons, `role="alert"` on errors, colour never the only signal (always add text).
14. Mobile first; check at phone width.
15. No new runtime dependencies without asking. No Prisma, Redis, custom auth, separate server, Docker, or model training.
16. Neutral wording in UI text: "potential concern", never blame a named facility or declare a legal violation.
17. Voice input and offline drafts require explicit consent, never auto-submit, and never cache authenticated API responses or credentials. The service worker (`public/sw.js`) caches public shell assets only.
18. New feature env vars are documented in `.env.example` and validated in `lib/env.ts`: `SUPABASE_EVIDENCE_BUCKET`, `CRON_SECRET`, `VISION_MODEL`, `MAP_MIN_GROUP_SIZE`/`PUBLIC_MAP_MIN_GROUP_SIZE`, `CHAT_MAX_TOKENS`, `CHAT_TIMEOUT_MS`, `DEMO_SUPABASE_URL`, `DEMO_SUPABASE_SERVICE_ROLE_KEY`, `DEMO_RESET_SECRET`.

## Commands
```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run build
npm audit
```
Copy `.env.example` to `.env.local` and fill in the keys.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
