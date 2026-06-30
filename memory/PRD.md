# Grid AI — Mobile Networking Assistant (MVP)

## Vision
Premium, corporate-grade AI networking assistant for sales reps and founders. Capture business cards at events, extract structured contacts with Gemini vision AI, and never forget to follow up — with a WhatsApp-style demo experience matching gridai.in.

## Tech Stack
- **Frontend**: Expo SDK 54 + Expo Router 6 (React Native 0.81)
- **Backend**: FastAPI + MongoDB (motor)
- **AI**: Gemini 2.5 Flash (vision OCR + text suggestions) via `emergentintegrations` LlmChat using EMERGENT_LLM_KEY
- **Storage**: AsyncStorage for local user, MongoDB for all server data

## Design System
Forest Green (`#1E4D3B`) + Slate corporate palette (intentional rejection of generic blue/navy AI themes). Light theme, iOS-native spacing, Phosphor/Ionicons. See `/app/design_guidelines.json`.

## Implemented Surfaces
| Route | Purpose |
|---|---|
| `/onboarding` | Full-bleed hero w/ office image + name/email/company form |
| `/(tabs)/index` | Home — greeting, scan CTA, live stats, feature grid |
| `/(tabs)/contacts` | Searchable contact list w/ avatars |
| `/(tabs)/scan` | Camera + library card capture w/ AI extraction overlay |
| `/(tabs)/followups` | Pending/Done tabs, mark-done quick action |
| `/(tabs)/profile` | Plan, credits, powerful-features grid, sign-out |
| `/contact/[id]` | Hero banner, quick actions (email/call/WhatsApp/follow-up), AI follow-up message generator |
| `/scan-result` | Verify AI-extracted JSON, save + auto-create follow-up |
| `/whatsapp-demo` | **MOCKED** WhatsApp chat replicating gridai.in screenshot |
| `/campaigns` | Email/WhatsApp campaign list + create modal |
| `/calendar` | 7-day strip + voice-note form (transcript saved server-side) |

## Backend API (all `/api/*`)
- `POST /user`, `GET /user/{id}`
- `POST /scan/business-card` — Gemini vision JSON extraction
- `POST/GET/PATCH/DELETE /contacts[/{id}]` (search via `?q=`)
- `POST/GET /followups`, `PATCH /followups/{id}/done`
- `POST /followups/suggest-message` — Gemini text generation
- `POST/GET /campaigns`
- `POST/GET /voice-notes`
- `GET /stats`

## Integrations
- **Gemini 2.5 Flash** via Emergent Universal LLM Key (configured in `/app/backend/.env`)
- **WhatsApp**: MOCKED — in-app simulated chat UI (per user MVP choice; real Twilio integration can be added later)

## Test Coverage
- Backend pytest suite: **16/16 passing** (`/app/test_reports/iteration_2.json`)
- Frontend onboarding → tabs → WhatsApp demo flow verified by testing agent

## Notable MVP Trade-offs
- Auth: single-user local AsyncStorage onboarding (no password); server stores user records by UUID. Multi-user/JWT can be added later.
- WhatsApp is mocked in-app demo, not real Twilio Business API.
- Camera scanner uses `expo-image-picker` (camera + library) rather than custom CameraView for reliability in Expo Go.
