# Project: Lost & Found AI
An AI-powered Lost & Found platform for campuses, public spaces, and large events.

## Hackathon problem statement
Domain: Campus Life | Automation | Image Intelligence | Multi-Agent Collaboration.
Lost and found reports are kept separately and matching is manual and slow. Build a platform that intelligently connects lost-item reports with found-item submissions by analysing images, descriptions, timestamps, and locations. The system should autonomously identify potential matches, verify ownership through relevant questions, notify users about possible matches, and facilitate recovery of belongings through a coordinated agentic workflow.
The project will be assessed by an AI judge, so everything must be clearly documented, actually working, and mapped to these requirements.

## Tech stack (all free tier, strict)
- Next.js (App Router, TypeScript, Tailwind CSS), deployed on Vercel
- Supabase: Auth, Postgres + pgvector, Storage, Realtime, Row Level Security
- Gemini API (key from Google AI Studio) for vision analysis, structured JSON output, embeddings, and match re-ranking
- Leaflet + OpenStreetMap for maps; qrcode + html5-qrcode for handover; Web Speech API for voice input; Canvas API for blurring; browser-image-compression; Recharts for the dashboard
- Do NOT use any email service, video service, SMS/WhatsApp service, paid API, or extra vector database. Notifications are in-app (Supabase Realtime). Telegram is an optional later extra.
- Agents run as Next.js server route handlers under `/app/api/agents/*`. The Gemini key and Supabase service-role key must NEVER appear in client code.

## Multi-agent design
Agents are simple server functions with distinct prompts, logging every action to an `agent_logs` table:
1. **Intake Agent**: reads photo + text, returns structured JSON (category, brand, color, material, condition, visible text, distinguishing marks, sensitivity flag, bounding boxes of sensitive regions, photo quality, and 2-3 hidden details for verification).
2. **Matching Agent**: hard filters, then pgvector shortlist, then weighted score (embedding 40%, attributes 25%, location 20%, time 15%), then Gemini re-rank with plain-language reasons.
3. **Verification Agent**: generates ownership questions from the finder's hidden details, scores the claimant's answers.
4. **Notification Agent**: creates in-app notifications.
5. **Handover Agent**: suggests a safe pickup point and time, generates a one-time QR code, closes the case when scanned.

## Core workflows
- **Finder**: submit photo + description + location + time -> Intake Agent analyses -> sensitive areas are blurred, hidden details are chosen -> item is saved and embedded -> Matching Agent runs immediately against all open lost reports -> finder sees a live status timeline -> handover and QR scan.
- **Owner**: submit lost report (text, voice, optional photo, location, time window) -> Intake Agent structures it -> saved and embedded -> matched against open found items now and continuously for every future found item -> owner reviews candidates with explanations (blurred photos only) -> answers verification questions -> handover with one-time QR.
- Matching triggers on every new report of either type, scanning open reports of the opposite type.
- **Thresholds**: score 80+ notify both and start verification; 50-79 notify owner as a possible match; below 50 keep watching.
- A high match score never releases an item. Only passing hidden-detail verification does.

## Case state machine
`reported`, `matched`, `verifying`, `verified`, `handover`, `returned`. Side states: `rejected`, `expired`, `escalated`. Every transition writes to `agent_logs`, which powers a live timeline in the UI.

## Key differentiating features
1. Hidden-detail verification (details never shown publicly)
2. Explainable match score
3. Location-time plausibility
4. Sensitive-item protection (IDs, cards): blur burned into pixels via Canvas, original kept private, solid box for text, whole-image hide if the AI is unsure
5. Trust score and fraud detection
6. Proactive matching
7. Multilingual input (English, Hindi, Telugu)
8. One-time QR handover
9. Impact dashboard

## Security and responsibility rules
- Row Level Security on all tables; `hidden_details` and original images readable only by the item owner and the server
- Private storage buckets with signed URLs; claimants only ever see the blurred public-safe image
- Structured JSON output from Gemini; models must return `null` instead of guessing
- Low confidence leads to human/admin review (`escalated`), never a guess

## How we will work
- One prompt at a time. Do only what the current prompt asks, then stop and wait.
- After each step, explain what was created and how to test it.
- Keep code clean, commented, and typed, since the repo is judged.
- Never put secrets in code or in chat. Use `.env.local` and keep `.env.example` updated.

## Decisions
1. **Credentials & Models**:
   - The user manages Supabase credentials and the Gemini API key in `.env.local`; never ask for secrets in chat.
   - Never hardcode model IDs anywhere. Read them from `GEMINI_VISION_MODEL` and `GEMINI_EMBEDDING_MODEL`.
   - Use a Flash-class model for vision, JSON output, and re-ranking.
   - For embeddings, use a current Gemini embedding model configured to output 768 dimensions (`vector(768)` database column).
   - Verify the current model names and the output-dimension option in the official Gemini docs before using them.

2. **Upload Sequence (strict)**:
   - a. The client compresses the photo, then uploads the ORIGINAL to the `private-images` bucket only.
   - b. The client calls the intake route with the storage path. The server downloads the image with the admin client and sends it to Gemini.
   - c. Intake returns the JSON, including the sensitive-region bounding boxes.
   - d. The client burns the blur or solid boxes into a new image using Canvas, then uploads that redacted copy to `public-safe-images`.
   - e. The original is never copied into `public-safe-images`.
   - f. If an item is sensitive but boxes are missing or confidence is low, create no public image at all. Show the text description only and mark the case `escalated`.

3. **Trust Score & Admin Review**:
   - Trust score starts at `100`.
   - Subtract `10` for each failed verification; subtract `20` if a user attempts `5` or more claims in 24 hours; add `5` for each completed return.
   - Block new claims when trust score is below `40`.
   - Add a `role` column to `profiles` (`user` or `admin`).
   - Add a minimal `/admin` review queue for `escalated` cases (built late, kept simple).

4. **Pickup Points**:
   - Seed a fixed `pickup_points` table (`id`, `name`, `lat`, `lng`, `description`) with 4–5 sample campus locations (e.g., Security Desk, Library Counter, Main Gate, Student Center). Coordinates can be edited later; users cannot define their own.

5. **Voice & Multilingual Input**:
   - Include a manual language selector (`English`, `Hindi`, `Telugu`) and a text fallback that always works.
   - Show the voice button only if the browser supports `SpeechRecognition`.

## Quality Bar (the project is assessed on these five areas)

1. **Code quality**
   - TypeScript strict mode, no `any`, no unused code, no commented-out code.
   - Small focused modules. Shared constants live in `lib/config.ts`. No magic numbers.
   - Validate every external input (request bodies, Gemini output, env vars) with `zod`. Add `lib/env.ts` that validates required env vars at startup.
   - One consistent API error shape: `{ error: { code, message } }`, with correct HTTP status codes.
   - Short comments that explain WHY. JSDoc on exported functions.
   - ESLint and `tsc` must pass with zero warnings.

2. **Efficiency**
   - Select only the columns needed. No N+1 queries (batch with `in()` or joins). Use `Promise.all` for independent calls.
   - Limit Gemini calls: skip re-analysis when data exists, cap re-rank size, use text-only calls where images are not needed, retry only once.
   - Server components by default. Load Leaflet and Recharts with `next/dynamic`. Use `next/image` where possible. Paginate lists (page size `20`).
   - Add database indexes for every column used in filters and joins (`items` `status`/`type`/`user_id`, `matches` `lost_id`/`found_id`, `agent_logs` `case_id`, `notifications` `user_id`).

3. **Accessibility (target WCAG 2.2 AA)**
   - Semantic HTML landmarks (`header`, `nav`, `main`), a `"Skip to content"` link, one `h1` per page, logical heading order.
   - Every input has a visible label. Errors are linked with `aria-describedby` and announced via `role="alert"`. Status changes, notifications, and live timeline updates use `aria-live="polite"`.
   - Full keyboard operation with a visible focus ring. The dropdowns (notification bell, user menu) close on `Escape` and manage focus. The map has a text alternative: the coordinates are editable as text and the GPS button works without dragging.
   - Never use color alone to convey status (always add text or an icon). Contrast of at least `4.5:1`. Alt text on every meaningful image. Respect `prefers-reduced-motion`. Touch targets of at least `44px`.

4. **Security (and security testing)**
   - RLS on every table, owner checks in every route, service-role key and Gemini key server-side only.
   - Rate limit all API routes per user (simple in-memory limiter in `lib/rateLimit.ts` is acceptable, documented as a limitation).
   - Security headers in `next.config` (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options` or `frame-ancestors`, `Referrer-Policy`, `Permissions-Policy` allowing camera, microphone, and geolocation for `self` only).
   - Treat all user text as untrusted before sending it to Gemini (prompt injection defense). Never log secrets, image data, or answers. Generic error messages.
   - Hash one-time tokens. Use short signed URL expiry. Never use `dangerouslySetInnerHTML`.
   - Run `npm audit` and report the result.
   - Add automated security tests (see Testing).

5. **Testing and problem statement alignment**
   - Use Vitest. Unit tests for: haversine distance, score combination and thresholds, attribute scoring, redaction box conversion, `zod` schemas, rate limiter, trust score rules.
   - Security tests: a SQL test script in `/supabase/tests` that proves RLS (user B cannot read user A's `item_secrets` or private images), plus route tests for unauthenticated and wrong-owner requests returning `401`/`403`/`404`.
   - `README` contains a `"Requirement mapping"` table: each phrase of the problem statement (analyses images, descriptions, timestamps, locations; autonomously identifies matches; verifies ownership through questions; notifies users; coordinated agentic workflow) mapped to the feature and the file that implements it.
   - `npm test` must be a documented script.
