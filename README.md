# VayuDrishti (वायुदृष्टि)

**Environmental Intelligence & Statutory Compliance Platform for India**

VayuDrishti is a Next.js web application for reporting air quality and environmental incidents, reviewing historical monitoring station data, performing deterministic CPCB NAAQS compliance screening, and managing corrective-action case lifecycles.

> **Important Data Disclaimer:** Monitoring station readings in VayuDrishti represent **historical ambient air quality data** (and synthetic nationwide demonstration data in Demo Mode), **not** live real-time sensor streams. All compliance calculations (threshold checks, z-score anomaly screening, and averaging-period compatibility) are performed deterministically in code (`lib/analysis.ts`, `lib/standards.ts`); AI models are used solely to generate plain-language explanations and research summaries.

---

## Key Features

- **Interactive India Map & Station Directory:** Leaflet-powered map (`components/dashboard/IndiaMap.tsx`) displaying monitoring stations with CPCB AQI bands, `PM2.5` / `PM10` summaries, and optional PIB government notification markers.
- **Environmental Analytics (`/analytics`):** Regional state filtering, mean AQI summary, 30-day `PM2.5` station trajectory charts (`MiniReadingsChart`), and all-region community report status counts.
- **Incident Reporting (`/report`):** Validated incident submission with Geoapify location autocomplete (plus local Indian city fallback), pollutant selection, optional private Supabase Storage evidence uploads (`case-evidence` bucket), and tracking IDs.
- **Explainable Compliance Screening (`/api/analyze`):** Deterministic comparison against CPCB NAAQS 2009 standards (`60 µg/m³` 24-hour for `PM2.5`, `100 µg/m³` 24-hour for `PM10`), requiring matching averaging periods and sufficient baseline samples before claiming a breach.
- **Vayu Assistant (`/api/chat`):** Context-aware environmental Q&A assistant backed by OpenRouter with a deterministic rule-based fallback.
- **Case Web Research (`/api/incidents/[id]/research`):** Officer-only web research via Tavily and grounded synthesis, with strict hostname/subdomain domain classification (`lib/research.ts`).
- **PDF Case Reports (`lib/pdf.ts`):** Client-side PDF export via `jspdf` summarizing incident details, compliance analysis, and timeline events.
- **Isolated Demo Mode (`/api/demo/auth`, `/api/demo/reset`):** Cookie-signed (`HMAC-SHA256`) in-memory sandbox with 15 nationwide synthetic stations across 10 Indian states/UTs and 40 sample incidents.

---

## Roles & Capabilities

| Role | Capabilities |
| --- | --- |
| **Public / Anonymous** | View map, station summaries, public community report summaries (coarse area labels only), and track an incident by ID. Submit new reports (rate-limited). |
| **Resident (Authenticated / Demo)** | Submit and track personal reports, view own case timelines, upload evidence attachments, and use Vayu Assistant. |
| **Officer / Admin** | Access officer queue (`/cases`, `/monitoring`, `/compliance`), assign case owners, toggle urgency/monitoring flags, manage corrective-action tasks, run case web research, and transition case statuses through closure. |

---

## Incident Lifecycle & Workflow

Incidents progress through four statuses enforced both in the UI (`StatusControl.tsx`) and atomically in PostgreSQL (`updateIncidentFields()` calls `v2_patch_incident` for incident PATCH updates, while `v2_change_incident_status` is the earlier status-only RPC):

1. **`open`** → **`under_review`**
2. **`under_review`** → **`action_taken`** (or back to **`open`** with a reason ≥ 3 characters)
3. **`action_taken`** → **`closed`** (or back to **`under_review`** with a reason ≥ 3 characters)
4. **`closed`** — Locked against further status, assignment, or flag modifications.

Closing a case requires:
- Zero incomplete corrective-action tasks (`corrective_actions.status <> 'completed'`).
- At least one recorded `action` event in `case_events`.
- A resolution reason of at least 3 characters.
- Matching `expectedVersion` (optimistic concurrency control).

---

## Technology Stack

Verified against `package.json`:

- **Framework:** Next.js `16.5.3` (App Router, Turbopack)
- **Language:** TypeScript `5.9.3`, React `19.3.1`
- **Styling:** Tailwind CSS `3.4.17`
- **Database & Auth:** `@supabase/supabase-js` `2.118.0`
- **Validation:** `zod` `4.6.7`
- **Mapping:** `leaflet` `1.9.4`
- **PDF Export:** `jspdf` `4.2.1`
- **Animations / 3D:** `gsap` `3.15.1`, `motion` `15.0.3`, `three` `0.187.0`

---

## Project Directory Structure

```text
├── app/
│   ├── analytics/          # Regional analytics page
│   ├── api/                # Route Handlers (analyze, chat, demo, evidence, geocode, incidents, news, notifications, officer, stations)
│   ├── cases/              # Case queue & /cases/[id] detail views
│   ├── compliance/         # Compliance view
│   ├── login/              # Auth & password reset
│   ├── monitoring/         # Monitoring view
│   ├── notifications/      # Notification inbox
│   ├── overview/           # Role-aware dashboard overview
│   ├── report/             # Incident submission form
│   ├── updates/            # Community updates & news feed
│   └── layout.tsx          # Root layout & font variables
├── components/
│   ├── airtrace/           # Landing-page report flow, complaint tracking, footer
│   ├── case/               # Case detail, status control, timeline, research panel
│   ├── chat/               # Vayu Assistant
│   ├── dashboard/          # Map, stations, charts, overview
│   ├── landing/            # Public landing experience (WebGL + static fallback)
│   ├── officer/            # Officer queue, overview, monitoring, compliance views
│   ├── report/             # Report form, location search, photo upload
│   └── ui/                 # Shared primitives (Button, Card, Badge, Sidebar, SiteShell, states)
├── data/                   # Static seed & AI cache JSON
├── docs/                   # PRD, TRD, architecture, API contract, UI/UX docs
├── lib/
│   ├── __tests__/          # Unit tests (node:test)
│   ├── demo/               # Isolated demo auth, dataset, and in-memory store
│   ├── supabase/           # Supabase client helpers
│   ├── ai.ts               # OpenRouter / HF / deterministic explanation fallback
│   ├── analysis.ts         # Deterministic z-score, threshold, and data-quality engine
│   ├── db.ts               # Supabase data access & RPC wrappers
│   ├── pdf.ts              # Client-side PDF report generator
│   ├── rateLimit.ts        # Shared in-memory sliding-window limiter
│   ├── research.ts         # Tavily search & domain classification
│   ├── safeUrl.ts          # Safe URL validation
│   ├── schemas.ts          # Zod request/response schemas
│   └── standards.ts        # CPCB NAAQS 2009 standards registry
├── scripts/                # Test runner, seed scripts, integration checks
└── supabase/migrations/    # Incremental SQL migrations (000–006 + pre/postflight checks)
```

---

## Prerequisites

- **Node.js** 20+ (tested on Node.js v24) and **npm**
- A **Supabase** project (optional if running in Demo Mode only)

---

## Local Installation & Development

```bash
npm install
# macOS / Linux:
cp .env.example .env.local
# Windows CMD:
copy .env.example .env.local
# Windows PowerShell:
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### Available npm Scripts

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `next dev` | Start local development server |
| `build` | `next build` | Build production bundle |
| `start` | `next start` | Start production server |
| `typecheck` | `tsc --noEmit` | Run TypeScript type checking |
| `test` | `node scripts/run-tests.mjs` | Run unit tests and integration regression checks |
| `lint` | `echo ...` | Prints reminder to run `npm run typecheck` (no ESLint config installed) |

---

## Environment Variables

Based on `.env.example` and server code:

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `DEMO_MODE` | Optional | Server | Set to `true` for offline/seed fallback |
| `NEXT_PUBLIC_DEMO_MODE` | Optional | Client | Enables Demo Mode UI controls |
| `DEMO_SESSION_SECRET` | Required for Demo Login | Server | Random string ≥ 32 chars (e.g. `openssl rand -hex 32`) for HMAC-SHA256 demo session cookies (`/api/demo/auth`) |
| `DEMO_RESET_SECRET` | Required in Prod for Reset | Server | Protects `POST /api/demo/reset` (`x-demo-reset-secret` header) in production; not required for ordinary demo login |
| `NEXT_PUBLIC_SUPABASE_URL` | Required for Live DB | Client/Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required for Live DB | Client/Server | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Required for Live Writes/RPCs | Server only | Supabase service-role key (never expose to client) |
| `OPENROUTER_API_KEY` | Optional | Server only | Primary AI provider for Vayu Assistant & explanations |
| `OPENROUTER_MODEL` | Optional | Server only | Defaults to `openrouter/free` |
| `HF_TOKEN` | Optional | Server only | Secondary AI fallback when OpenRouter is unset or fails |
| `HF_MODEL` | Optional | Server only | Defaults to `openai/gpt-oss-120b` |
| `TAVILY_API_KEY` | Optional | Server only | Enables officer case web research (`/api/incidents/[id]/research`) |
| `GEOAPIFY_API_KEY` | Optional | Server only | Enables India location autocomplete; falls back to local city list if unset |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Legacy / Unused | Client | Present in `.env.example`; current evidence uploads use private Supabase Storage (`case-evidence` bucket) |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Legacy / Unused | Client | Present in `.env.example`; current evidence uploads use private Supabase Storage (`case-evidence` bucket) |

---

## Supabase Configuration & Migrations

SQL migrations in `supabase/migrations/` are **not** automatically applied—review and run them in the Supabase SQL Editor.

- **New hosted Supabase project:** Follow the exact sequence in `supabase/migrations/003_recovery_guide.md` (`002_preflight_check.sql` → `002_ecosignal_integration.sql` → `002_postflight_check.sql` → `003_preflight_check.sql` → `003_compatibility_fixes.sql` → `003_postflight_check.sql`, without rerunning `VayuDrishti_Setup.sql` or `001_fix_rls_and_atomic_rpcs.sql`). Then apply `004_consolidate_rpcs.sql` and `005_atomic_incident_patch.sql`.
- **Existing deployments:** Inspect your current hosted schema and migration state first (for example, using the `*_preflight_check.sql` scripts) before applying only the migrations your database actually needs.
- **Role of `004` and `005`:**
  - `004_consolidate_rpcs.sql` supersedes the RPC definitions (`v2_change_incident_status`, `v2_record_analysis`) from `002_ecosignal_integration.sql` and `003_compatibility_fixes.sql`, but does **not** eliminate their other schema/table changes (`002` and `003` are executed as part of the documented recovery-guide sequence above, not as standalone scripts outside that procedure). It also replaces `case_events_kind_check` by exact column lookup and pre-validates/validates `incidents_air_pm_value_check`.
  - `005_atomic_incident_patch.sql` adds the atomic `v2_patch_incident` RPC combining status transitions, assignment/urgency/monitoring updates, optimistic `version` locking, and `case_events` logging in one transaction.

---

## Demo Mode

- Set `DEMO_SESSION_SECRET` in `.env.local` to a random 32+ character string (`openssl rand -hex 32`) to enable Demo Login.
- If `DEMO_SESSION_SECRET` is unset or shorter than 32 characters, `POST /api/demo/auth` fails closed with HTTP `503 DEMO_UNCONFIGURED`.
- Demo sessions operate exclusively against the in-memory `lib/demo/store.ts` workspace and never write to Supabase.

---

## Deployment (Vercel)

- The app is structured for Next.js App Router deployment on Vercel.
- Configure the required environment variables in Vercel Project Settings, and ensure your Supabase database has the required schema and RPCs applied (see the **Supabase Configuration & Migrations** section above) before deploying.
- **Note:** In-memory rate limiters in `app/api/chat/route.ts` and `app/api/incidents/route.ts` are per-instance; for distributed multi-instance rate limiting in production, back them with a shared store.

---

## Security Notes

- **CSP (`next.config.ts`):** `unsafe-eval` is removed from `script-src`; `unsafe-inline` is retained as an accepted trade-off for Next.js static rendering.
- **XSS Protection:** Leaflet popups (`IndiaMap.tsx`) use DOM `createElement` + `textContent` and `safeHttpUrl()` (no `innerHTML`).
- **Upload Validation:** `POST /api/evidence` verifies JPEG, PNG, WebP, and PDF magic bytes against declared MIME types.
- **Privacy:** Public incident summaries (`coarseAreaLabel`) strip street/unit segments before returning area labels.
