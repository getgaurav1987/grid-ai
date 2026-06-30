# Grid AI — Mobile Networking Assistant

## Vision
Premium, corporate-grade AI networking assistant for sales reps and founders. Capture business cards at events, extract structured contacts with Gemini vision AI, never forget to follow up, and keep all your meeting context in one place.

## Tech Stack
- **Frontend**: Expo SDK 54 + Expo Router 6 (React Native 0.81)
- **Backend**: FastAPI + MongoDB (motor)
- **AI**: Gemini 2.5 Flash (vision OCR, translation, follow-up text) + OpenAI Whisper-1 (voice transcription) via `emergentintegrations` + Emergent Universal LLM Key
- **Storage**: AsyncStorage for local user, MongoDB for all server data, base64 inline for images/attachments

## Design System
Forest Green (`#1E4D3B`) + Slate corporate palette (intentional rejection of generic blue/navy AI themes). Light theme, iOS-native spacing, Ionicons. See `/app/design_guidelines.json`.

## Implemented Surfaces
| Route | Purpose |
|---|---|
| `/onboarding` | Full-bleed hero w/ office image + name/email/company form |
| `/(tabs)/index` | Home — greeting, scan CTA, live stats, feature grid |
| `/(tabs)/contacts` | Searchable contact list w/ avatars + **CSV export** for Google Sheets |
| `/(tabs)/scan` | Camera + library card capture w/ AI extraction overlay |
| `/(tabs)/followups` | Pending/Done tabs, mark-done quick action |
| `/(tabs)/profile` | Plan, credits, powerful-features grid, sign-out |
| `/contact/[id]` | Hero banner, quick actions (email/call/WhatsApp/follow-up), AI follow-up generator, **vCard export**, **Translate** modal (8 langs), **Documents & Selfies** attachments |
| `/scan-result` | Verify AI-extracted JSON, **Front + Back card merging**, language badge, save + auto-create follow-up |
| `/whatsapp-demo` | **MOCKED** WhatsApp chat replicating gridai.in screenshot |
| `/campaigns` | Email/WhatsApp campaign list + create modal (real send pending API key) |
| `/calendar` | 7-day strip + **real voice recording (expo-audio)** + **Whisper-1 transcription** |

## Backend API (all `/api/*`)
- `POST /user`, `GET /user/{id}`
- `POST /scan/business-card` — Gemini vision JSON extraction + language detection
- `POST/GET/PATCH/DELETE /contacts[/{id}]` (search via `?q=`)
- `GET /contacts/export.csv` — Google Sheets-ready CSV download
- `GET /contacts/{id}/vcard` — RFC 6350 vCard for Apple/Google Contacts
- `POST/DELETE /contacts/{id}/attachments[/{attachment_id}]` — docs & selfies
- `POST /translate` — Gemini multilingual translation
- `POST/GET /followups`, `PATCH /followups/{id}/done`
- `POST /followups/suggest-message` — Gemini text generation
- `POST/GET /campaigns`
- `POST/GET /voice-notes`
- `POST /transcribe` — OpenAI Whisper-1 audio transcription (multipart upload)
- `GET /stats`

## Integrations
- **Gemini 2.5 Flash** (OCR, translation, follow-up text) — Emergent Universal Key
- **OpenAI Whisper-1** (speech-to-text) — Emergent Universal Key
- **WhatsApp messaging**: MOCKED — in-app simulated chat (real Twilio Business API skipped per user)
- **Email send**: Stubbed (no key provided) — UI saves campaigns to DB; SendGrid/Resend integration ready when key is supplied

## Test Coverage
- Backend pytest suite: **25/25 passing** (`/app/test_reports/iteration_3.json`)
- Frontend smoke: onboarding → tabs → scan/contact/calendar all verified

## Notable MVP Trade-offs
- Auth: single-user local AsyncStorage onboarding (no password). Multi-user JWT can be added later.
- WhatsApp messaging is mocked in-app; real Twilio integration was explicitly deferred by user.
- Email campaigns persist to DB; actual sending awaits user-provided SendGrid/Resend key.
- Voice notes work via Whisper transcription. Background recording requires a native build (won't function in Expo Go).
