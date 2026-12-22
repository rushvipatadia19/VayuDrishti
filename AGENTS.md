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
Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 3 (tokens in `tailwind.config.js`), Zod 4, Supabase (Postgres + Auth) with `data/seed.json` as read-only demo fallback when `DEMO_MODE=true` or Supabase is unconfigured, Cloudinary (unsigned image upload, store only the URL), OpenRouter / Hugging Face Inference for explanations and chat, hand-written SVG charts (no Recharts), Leaflet (client-side only), jsPDF. Hosting: Vercel.

## Rules
1. `params`, `searchParams`, `cookies()`, `headers()` are async: `await` them.
2. `'use client'` only for hooks, events and browser APIs. Load the Leaflet map client-side only; use `CircleMarker`.
3. TypeScript strict, no `any`.
4. Every data component handles loading (`Skeleton`), error (`ErrorBanner` with retry), empty (`EmptyState`) and data.
5. All HTTP from components goes through `api()` / `useApi()` in `lib/`. Use relative URLs.
6. Backend = Route Handlers in `app/api/**/route.ts`. Responses use `ok()` / `fail()` from `lib/response.ts`. Validate every body with Zod `safeParse`.
7. All data goes through `lib/db.ts`. Use the server-only service-role client (`lib/supabase/server.ts`) for writes after authorizing the caller. Never silently fall back to in-memory data in live mode.
8. **Compliance decisions are made in code (`lib/analysis.ts`), never by the model.** The model only explains, using facts computed by code. It must never supply or decide a threshold.
9. Secrets: `SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`, `HF_TOKEN`, `TAVILY_API_KEY`, `GEOAPIFY_API_KEY` are server-side only, never `NEXT_PUBLIC_`. Never log secrets. Never send personal data to the model.
10. Auth & RBAC: Supabase Auth with `resident`, `officer`, `admin` roles stored in `profiles`. Server routes enforce permissions using `getAuthenticatedUser(req)`.
11. Tailwind tokens only where practical; avoid inline styles and raw hex in components. Use shared `Button`, `Card`, `Badge`, `EmptyState`, `ErrorBanner`.
12. Accessibility: labels on inputs, `aria-label` on icon buttons, `role="alert"` on errors, colour never the only signal (always add text).
13. Mobile first; check at phone width.
14. No new runtime dependencies without asking. No Prisma, Redis, custom auth, separate server, Docker, or model training.
15. Neutral wording in UI text: "potential concern", never blame a named facility or declare a legal violation.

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
