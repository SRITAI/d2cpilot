# D2C Airlines — Free Boarding Pass Integration Setup

This feature keeps all credentials strictly server-side (`server.mjs` locally or `api/boarding-pass.js` in serverless deployment). Confirmed boarding passes are **only** issued after genuine backend database persistence.

## 1. Local Development Server
Run the built-in Node 26 server (zero npm dependencies required):
```bash
node server.mjs
```
When Supabase credentials are omitted in local development (`REQUIRE_SUPABASE=false`), leads are validated, deduplicated, rate-limited, and persisted into `private/boarding-passes.db` (Node SQLite). Never expose `.env` or `private/`.

## 2. Supabase Postgres Setup
1. Sign in / connect your Supabase project.
2. Run [001_boarding_passes.sql](supabase/migrations/001_boarding_passes.sql) in the Supabase SQL Editor (creates `public.boarding_passes`, indexes, and strict RLS blocking `anon`/`authenticated` access).
3. Set in `.env` (or Vercel Environment Variables):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `REQUIRE_SUPABASE=true` (recommended for production)

## 3. Google Sheets Append Integration
1. Create a Google Cloud Service Account with the **Google Sheets API** enabled and download its JSON key.
2. Share your target Google Sheet with the Service Account `client_email` as **Editor**.
3. Set in `.env`:
   - `GOOGLE_SHEETS_SPREADSHEET_ID`
   - `GOOGLE_SHEETS_RANGE=Sheet1!A:K`
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`

## 4. Transactional Email Integration (Agency + Passenger Boarding Pass)
1. Verify your sending domain in [Resend](https://resend.com) and create a server API key.
2. Set in `.env`:
   - `RESEND_API_KEY`
   - `RESEND_FROM=D2C Airlines <boarding@d2cpilot.in>`
   - `AGENCY_NOTIFICATION_EMAIL=hello@d2cpilot.com`
