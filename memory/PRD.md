# Grid AI — Mobile Networking Assistant

## Vision
Premium, corporate-grade AI networking assistant for sales teams. Capture business cards at events, extract structured contacts with Gemini vision AI, dedup against existing contacts, manage follow-ups, and share leads across a team workspace — all from a single mobile app.

## Tech Stack
- **Frontend**: Expo SDK 54 + Expo Router 6 (React Native 0.81)
- **Backend**: FastAPI + MongoDB (motor) + JWT auth
- **AI**: Gemini 2.5 Flash (vision OCR, dedup matching, translation, follow-up text, voice→appointment) + OpenAI Whisper-1 (voice transcription) via `emergentintegrations` + Emergent Universal LLM Key
- **Auth**: bcrypt + JWT (HS256) via python-jose
- **Token storage**: expo-secure-store (mobile) / localStorage (web)

## Design System
Forest Green (`#1E4D3B`) + Slate corporate palette. Light theme, iOS-native spacing, Ionicons. See `/app/design_guidelines.json`.

## Implemented Surfaces
| Route | Purpose |
|---|---|
| `/onboarding` | Hero + 3 paths: Create workspace / Sign in / Join via invite code |
| `/(tabs)/index` | Home — greeting, scan CTA, stats (hot/warm/cold/appointments) |
| `/(tabs)/contacts` | Searchable contact list w/ hot/warm/cold filter chips + CSV export |
| `/(tabs)/scan` | Camera + library capture + AI extraction + dedup matcher |
| `/(tabs)/followups` | Pending/Done tabs, mark-done |
| `/(tabs)/profile` | Workspace pill + team list + manager invite, sign-out |
| `/contact/[id]` | Lead pill, owner badge, quick actions, AI follow-up, vCard, Translate, attachments (doc/selfie/video), share public profile |
| `/scan-result` | Verify scan + AI dedup merge prompt + lead-temperature picker + front/back merge |
| `/whatsapp-demo` | **MOCKED** WhatsApp chat replicating gridai.in |
| `/campaigns` | Email/WhatsApp campaign CRUD |
| `/calendar` | Voice recording + Whisper transcription + AI appointment extraction |

## Backend API (all `/api/*`, all protected unless noted)
### Auth (public)
- `POST /auth/signup` — creates workspace + first user as manager
- `POST /auth/login` — returns JWT + user + workspace
- `POST /auth/redeem` — joins existing workspace via invite code

### Auth (protected)
- `GET /auth/me`, `POST /auth/invite`, `GET /team`, `PATCH /workspace/webhook`

### Resource (all workspace-scoped + auth)
- `POST /scan/business-card` — Gemini vision + language + lead-status suggestion
- `POST /contacts/match` + `POST /contacts/merge` — AI dedup with field-level changes
- `POST/GET/PATCH/DELETE /contacts[/{id}]` (filters: q, lead_status, owner_user_id)
- `GET /contacts/export.csv` — workspace-scoped CSV (Google Sheets-ready)
- `GET /contacts/{id}/vcard`
- `POST/DELETE /contacts/{id}/attachments[/{aid}]` — docs / selfies / videos / products
- `POST /translate`
- `POST/GET /followups`, `PATCH /followups/{id}/done`, `POST /followups/suggest-message`
- `POST/GET/DELETE /appointments[/{id}]`
- `POST /voice/parse-appointment` — Gemini extracts date/time → Appointment
- `POST/GET /campaigns`, `POST/GET /voice-notes`
- `POST /transcribe` (Whisper)
- `GET /stats`

### Public (no auth)
- `GET /public/contact/{slug}` — sanitized digital profile for sharing

## Integrations
- **Gemini 2.5 Flash** (OCR, dedup, translation, appointment parsing, follow-up text) — Emergent Universal Key
- **OpenAI Whisper-1** (speech-to-text) — Emergent Universal Key
- **Emergent-managed Push Notifications** — `EMERGENT_PUSH_KEY` (placeholder in preview; auto-resolved on deploy). 5 triggers wired: new-contact-to-teammates, invite-redeemed-to-manager, follow-up-reminder (1h before / overdue, every 5 min check), appointment-reminder (30 min before, every 5 min check), daily 9am UTC digest. Android needs `/app/frontend/google-services.json` (provided by user). Real delivery requires Publish + native build.
- **Generic CRM webhook** — workspace-configured URL, fires on contact create/update
- **WhatsApp messaging**: MOCKED (paid bot deferred per user)
- **Email send**: stub (no key supplied) — UI saves campaigns; SendGrid/Resend ready to wire
- **Google Calendar push**: deferred per user (option 3A)

## Multi-Tenant Model
- Each user belongs to exactly one Workspace
- First signup of a workspace = `manager` (can invite, configure webhook)
- Subsequent users join via invite code = `member`
- All resources stamped with `workspace_id`; queries are workspace-scoped (verified via cross-workspace isolation tests)
- `owner_user_id` on contacts/followups/appointments lets managers see who's working on what

## Test Coverage
- Backend pytest suite: **23/23 passing** (`/app/test_reports/iteration_4.json`)
- Frontend smoke: signup → tabs → profile (workspace + team + invite) verified

## Notable Trade-offs
- No password reset / email verification yet (MVP scope)
- WhatsApp messaging mocked
- Email campaigns persist but don't send yet
- Background voice recording requires a native build (Expo Go limitation)
