# Lost & Found AI

An AI-powered Lost & Found platform for campuses, public spaces, and large events that connects lost-item reports with found-item submissions using multimodal vision analysis, vector similarity, privacy-preserving redaction, and coordinated recovery workflows.

## Overview
**Lost & Found AI** replaces disconnected spreadsheets and manual lost-and-found desks with a multi-agent workflow built on Next.js 16 (App Router, TypeScript, Tailwind CSS), Supabase (Auth, Postgres + `pgvector`, Storage, Realtime, RLS), and the Google Gemini API.

## Problem Statement
> Lost and found reports are kept separately and matching is manual and slow. Build a platform that intelligently connects lost-item reports with found-item submissions by analysing images, descriptions, timestamps, and locations. The system should autonomously identify potential matches, verify ownership through relevant questions, notify users about possible matches, and facilitate recovery of belongings through a coordinated agentic workflow.

### Requirement Mapping
| Problem Statement Phrase | Implemented Feature | Implementing File(s) |
| --- | --- | --- |
| Analyses images | Compressed JPEG intake, Gemini Vision structured JSON extraction, photo quality check, and sensitivity bounding boxes | [app/api/agents/intake/route.ts](app/api/agents/intake/route.ts), [lib/redact.ts](lib/redact.ts), [lib/redact-math.ts](lib/redact-math.ts) |
| Analyses descriptions | Multilingual input (English, Hindi, Telugu) + Web Speech API voice dictation normalized into English attributes & 768-dim `pgvector` embeddings | [components/ReportForm.tsx](components/ReportForm.tsx), [lib/gemini.ts](lib/gemini.ts), [app/api/agents/intake/route.ts](app/api/agents/intake/route.ts) |
| Analyses timestamps | Lost time windows vs. found timestamps, hard temporal filter (`found >= lost`), and 48h linear decay scoring | [lib/matching/scoring.ts](lib/matching/scoring.ts), [lib/agents/matching.ts](lib/agents/matching.ts) |
| Analyses locations | Leaflet + OpenStreetMap pin picker with GPS + editable coordinates, 2 km Haversine filter, and nearest pickup suggestion | [components/LocationPicker.tsx](components/LocationPicker.tsx), [lib/geo.ts](lib/geo.ts), [lib/handover/pickup.ts](lib/handover/pickup.ts) |
| Autonomously identifies matches | `match_candidates` HNSW `pgvector` shortlist, weighted scoring (40/25/20/15), and Gemini text-only re-ranking with plain-language reasons | [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql), [lib/agents/matching.ts](lib/agents/matching.ts), [app/api/agents/matching/route.ts](app/api/agents/matching/route.ts) |
| Verifies ownership through relevant questions | Intake Agent extracts 2–3 private hidden-detail Q&As into `item_secrets`, exposes match review + trust-score claim guard *(interactive claimant Q&A UI pending Verification Agent step)* | [app/api/agents/intake/route.ts](app/api/agents/intake/route.ts), [components/MatchReviewList.tsx](components/MatchReviewList.tsx), [app/api/matches/[id]/respond/route.ts](app/api/matches/[id]/respond/route.ts), [lib/trust.ts](lib/trust.ts) |
| Notifies users about possible matches | Deduplicated in-app alerts (`80+` both parties, `50–79` owner only) delivered live via Supabase Realtime | [lib/agents/notify.ts](lib/agents/notify.ts), [components/NotificationBell.tsx](components/NotificationBell.tsx) |
| Coordinated agentic workflow | Audited `agent_logs` state transitions, live Realtime case timeline, pickup scheduling, SHA-256 one-time QR handover, admin escalation queue, and Impact Dashboard | [components/CaseTimeline.tsx](components/CaseTimeline.tsx), [lib/agents/handover.ts](lib/agents/handover.ts), [app/scan/page.tsx](app/scan/page.tsx), [app/admin/page.tsx](app/admin/page.tsx), [app/dashboard/page.tsx](app/dashboard/page.tsx) |

## Features
- **Privacy-First Image Pipeline**: Originals go exclusively to a private Supabase bucket (`private-images`); normalized redaction boxes are burned permanently into pixels via HTML5 Canvas (`lib/redact.ts`) before saving to `public-safe-images`, stripping EXIF and GPS metadata.
- **Sensitive Item Escalation**: ID cards, bank cards, and passports with missing boxes or low redaction confidence (`< 0.6`) never receive a public image and route to `/admin` for manual review.
- **Explainable Multi-Signal Matching**: Combines `pgvector` cosine similarity (40%), public attribute agreement (25%), Haversine distance (20%), and time-window plausibility (15%), followed by Gemini text-only re-ranking with conflict capping (`<= 49`).
- **Multilingual & Voice Reporting**: Supports English (`en-IN`), Hindi (`hi-IN`), and Telugu (`te-IN`) voice dictation via Web Speech API with always-available text fallback and automatic English attribute extraction.
- **One-Time QR Handover**: Suggests the nearest campus pickup point, generates a 12-character Crockford Base32 code (`XXXX-XXXX-XXXX`) stored only as a SHA-256 hash, renders client-side QR codes, and rewards both users' `trust_score` (`+5`, capped at `100`) upon atomic confirmation via camera or manual entry.
- **Impact Dashboard**: Displays recovery rate, average return hours, status funnel, category breakdown, match score bands, and anonymized ~100 m grid hotspots via a `security definer` Postgres RPC (`dashboard_stats()`) cached for 60 seconds, with "View as table" toggles on every chart and map.

## Tech Stack
| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack, TypeScript strict mode) |
| Styling | Tailwind CSS v4 |
| Database & Auth | Supabase Auth, Postgres + `pgvector` (HNSW), Row Level Security |
| Storage & Realtime | Supabase Private Storage (signed URLs) + Supabase Realtime |
| AI Models | `@google/genai` (Flash-class Vision/JSON + 768-dim Embeddings via env) |
| Maps & Charts | Leaflet + OpenStreetMap (`react-leaflet`), Recharts |
| QR & Media | `qrcode`, `html5-qrcode`, `browser-image-compression`, HTML5 Canvas, Web Speech API |
| Testing | Vitest (`npm test`) + Postgres RLS SQL test script (`supabase/tests/rls.sql`) |

## Architecture
```mermaid
flowchart LR
  User["User Browser (Next.js App + Canvas + Leaflet + QR)"] -->|"Auth / RLS Reads / Realtime"| Supabase["Supabase (Auth, Postgres + pgvector, Private Storage)"]
  User -->|"Upload Original (private-images)"| PrivateBucket["private-images Bucket"]
  User -->|"Upload Redacted JPEG (public-safe-images)"| PublicBucket["public-safe-images Bucket"]
  User -->|"Authenticated API Calls"| NextApi["Next.js Route Handlers (/app/api/*)"]
  NextApi -->|"Admin Client (service_role)"| Supabase
  NextApi -->|"Vision JSON + Embeddings (GEMINI_API_KEY)"| Gemini["Google Gemini API"]
```

## Agent Workflow
1. **Intake Agent** (`app/api/agents/intake/route.ts`): Analyses uploaded photos/text, extracts public attributes, detects sensitive items, picks 2–3 private `hidden_details`, and embeds only public text (`768` dims).
2. **Matching Agent** (`lib/agents/matching.ts`): Runs `match_candidates` RPC, applies hard category/time/2 km filters, computes weighted scores, re-ranks top 5 candidates with Gemini (text-only), saves `>= 50` matches, and logs every stage.
3. **Notification Agent** (`lib/agents/notify.ts`): Dispatches deduplicated in-app alerts (`80+` both users; `50–79` lost owner).
4. **Handover Agent** (`lib/agents/handover.ts`): Suggests pickup point & time, stores `handovers` schedule, issues SHA-256-hashed 12-char codes, and atomically finalizes returns.
5. **Admin Review** (`app/admin/page.tsx`, `app/api/admin/items/[id]/resolve/route.ts`): Handles escalated sensitive cases with 5-minute audited private signed URLs.

```mermaid
stateDiagram-v2
  [*] --> reported
  reported --> matched : "Matching score >= 50"
  reported --> escalated : "Sensitive / low confidence"
  matched --> verifying : "Owner claims match"
  verifying --> verified : "Verification passed"
  verifying --> rejected : "Verification failed"
  verified --> handover : "Pickup planned"
  handover --> returned : "One-time QR confirmed"
  escalated --> reported : "Admin requeue"
  escalated --> returned : "Admin mark returned"
  escalated --> expired : "Admin mark expired"
```

## Setup
1. **Clone and install dependencies**:
   ```bash
   git clone https://github.com/Sairohan211/LostFindUni.git
   cd LostFindUni
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your Supabase, Gemini, and `DEMO_PASSWORD` values.
3. **Apply Supabase SQL migrations in exact order** (in **Supabase Dashboard -> SQL Editor**, or via `npx supabase db push`):
   1. `supabase/migrations/0001_init.sql`
   2. `supabase/migrations/0002_owner_delete_rollback_policies.sql`
   3. `supabase/migrations/0003_handover.sql`
   4. `supabase/migrations/0004_indexes_stats.sql`
   5. `supabase/migrations/0005_grants.sql`
4. **Optional — seed demo data** (populates 3 demo accounts and 20 sample items around `DEFAULT_MAP_CENTER`, excluding the live hero demo pair):
   ```bash
   npm run seed
   ```
5. **Run the development server**:
   ```bash
   npm run dev
   ```

## Deploying to Vercel
1. **Commit and push** your latest code to GitHub (`main`).
2. Open **Vercel -> Add New Project**, import `Sairohan211/LostFindUni` (Vercel auto-detects Next.js via `vercel.json`).
3. Under **Environment Variables** (Production & Preview), add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_VISION_MODEL` (e.g. `gemini-3.8-flash`)
   - `GEMINI_EMBEDDING_MODEL` (e.g. `gemini-embedding-001`)
4. Click **Deploy**, then visit `https://<your-app>.vercel.app/api/health` and confirm it returns `{"ok":true,"publicEnvConfigured":true,"serverEnvConfigured":true}`.
5. In **Supabase Dashboard -> Authentication -> URL Configuration**, add `https://<your-app>.vercel.app/**` to **Redirect URLs** (and set **Site URL** to your Vercel domain when live).

## Environment Variables
Validated via `zod` in [lib/env.ts](lib/env.ts):

| Variable | Scope | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Supabase service-role key (never exposed to browser) |
| `GEMINI_API_KEY` | Server-only | Google AI Studio API key |
| `GEMINI_VISION_MODEL` | Server-only | Active Gemini Flash-class model ID (e.g. `gemini-3.8-flash`) |
| `GEMINI_EMBEDDING_MODEL` | Server-only | Active Gemini embedding model ID configured for `768` dims (e.g. `gemini-embedding-001`) |
| `DEMO_PASSWORD` | Script-only | Password used by `npm run seed` for demo accounts (not required in production) |

## Security and Responsible AI
- **Row Level Security (RLS)**: Enabled on all 9 public tables and both private Storage buckets (`private-images`, `public-safe-images`). `item_secrets` is accessible only by the owning user; `token_hash` is revoked from `anon`/`authenticated`.
- **Hidden-Detail Separation**: `items` stores only public-safe attributes and public embeddings; private notes, hidden Q&As, and original photos stay isolated in `item_secrets` and `private-images`.
- **Burned-In Canvas Redaction**: Sensitive regions and visible hidden details are filled solid black on an HTML5 Canvas (`lib/redact.ts`) before uploading to `public-safe-images`, stripping EXIF/GPS metadata.
- **Prompt Injection Defense**: Untrusted user descriptions and private notes are wrapped inside explicit XML boundary tags (`<untrusted_user_description>`, `<untrusted_items_data>`) with instructions ignoring embedded directives.
- **Hashed One-Time Handover Codes**: Plaintext 12-character Crockford Base32 tokens are returned once and never stored or logged; only SHA-256 digests are persisted and validated with an atomic `status = 'pending'` update.
- **Rate Limiting & Security Headers**: `lib/rateLimit.ts` enforces per-user, per-route rate limits (`5/min` on handover confirm, `10/min` on AI routes, `30/min` on general routes). `next.config.ts` sets `Content-Security-Policy` (including a `frame-ancestors` allowlist for `'self'`, Vercel previews, and local/IDE webviews), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
  - *CSP Trade-off*: `script-src` and `style-src` allow `'unsafe-inline'` so Next.js 16 hydration scripts and Leaflet/Recharts inline styles load without per-request nonces.
- **Human Escalation & Honest Limits**: Sensitive items with missing bounding boxes or redaction confidence `< 0.6` automatically skip public image creation and enter `escalated` status for `/admin` review. Gemini vision bounding-box detection is not infallible, and the in-memory rate limiter operates per serverless instance.

## Accessibility
Targets **WCAG 2.2 AA**: semantic landmarks (`header`, `nav`, `main`), `"Skip to content"` link, single `h1` per page, `aria-describedby` + `role="alert"` form errors, `aria-live="polite"` regions, `Escape` key handling with focus return on dropdowns, editable latitude/longitude inputs alongside Leaflet, `"View as table"` toggles on all charts and hotspot maps, `44px`+ touch targets, `prefers-reduced-motion` support, and strict `eslint-plugin-jsx-a11y` rules. See [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

## Testing
- **Unit & Route Security Tests** (`Vitest`):
  ```bash
  npm test
  ```
  Covers Haversine math, weighted match scoring & conflict capping, attribute scoring, Canvas box conversion/padding, handover token generation/hashing/expiry, pickup suggestion math, trust score rules, rate limiting, and mocked route checks (`401`/`403`/`404`/`400` + secret leak assertions).
- **Database RLS Verification**:
  Run [supabase/tests/rls.sql](supabase/tests/rls.sql) in the Supabase SQL Editor (executes inside a rolled-back transaction proving User B cannot read User A's `item_secrets`, `private-images`, or `notifications`, and cannot modify `role` or `trust_score`).
- **Dependency Audit**:
  `npm audit` (checked across all installed dependencies) reported **`0` vulnerabilities**.

## Demo Script
*(3-minute live walkthrough)*
1. **Lost Report (0:00–0:40)**: Sign in as Owner, go to `/report/lost`, describe a black Samsung phone lost near the Student Center (with private note `"Cracked camera corner"`), set location/time, and submit.
2. **Found Report & Redaction (0:40–1:25)**: Sign in as Finder (Incognito), go to `/report/found`, upload a photo of the black phone, watch `Analysing photo` -> `Protecting privacy` -> `Finishing`, and inspect the blurred/redacted public image.
3. **Autonomous Match & Alert (1:25–1:55)**: Show the Realtime notification bell lighting up for Owner, open `/cases/[id]` to show the explainable score gauge, signal breakdown bars, and live timeline, and click **"This might be mine"**.
4. **Verification & Fraud Guard (1:55–2:20)**: *(Once Verification Agent UI is wired, demonstrate passing hidden-detail Q&A and blocking a low-trust/wrong-answer claim; for current state, set `matches.status = 'verified'` in SQL to advance to Handover.)*
5. **One-Time QR Handover (2:20–2:45)**: Owner opens **Arrange handover**, confirms pickup point/time, generates the QR + `XXXX-XXXX-XXXX` code; Finder scans/enters it on `/scan` -> `"Handover confirmed, thank you"` and both `trust_score` values reward `+5`.
6. **Impact Dashboard (2:45–3:00)**: Open `/dashboard` to show updated recovery rate, status funnel, category bars, and ~100 m campus hotspots (plus `"View as table"`).

## Limitations
- **Verification Agent & Q&A Screen**: Intake generates and stores `hidden_details` questions/boxes and `/api/matches/[id]/respond` supports claiming, but the interactive Verification Agent scoring route and claimant `/cases/[id]/verify/[matchId]` page are not yet implemented.
- **In-Memory Rate Limiter**: `lib/rateLimit.ts` uses process memory per instance; multi-instance production deployments would need Redis/Upstash for global rate-limit enforcement.
- **Web Speech API**: Voice dictation button renders only in browsers supporting `SpeechRecognition` / `webkitSpeechRecognition` (primarily Chromium).
- **CSP `'unsafe-inline'`**: Used to keep Next.js hydration scripts and dynamic Leaflet/Recharts styles working without nonce rewrites.

## Roadmap
- Add the **Verification Agent** (`/api/agents/verification` + `/cases/[id]/verify/[matchId]`) to score claimant answers against `item_secrets.hidden_details` and enforce failed-verification & spam-claim `trust_score` penalties automatically.
- Upgrade rate limiting to a shared distributed store (e.g., Upstash Redis) if scaling across multiple serverless regions.
- Add optional Telegram bot alerts alongside Realtime in-app notifications.
