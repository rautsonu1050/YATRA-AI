# YATRA AI

YATRA AI is an India-focused travel companion for planning trips, managing itineraries, finding sample stays and experiences, tracking budgets, and exploring destination information. It is a responsive web application built with React and TypeScript, with a server-side API and persistent SQLite-compatible storage. Cloudflare Workers, D1 and R2 are supported, as is Vercel deployment through Nitro.

The app is designed to work in demo mode without provider credentials. AI generation, authentication, payment testing, maps and other external services are optional integrations; the README explains what each integration does and where the demo boundaries are.

## Comprehensive documentation

For deeper product, design and implementation detail, see:

- [Product requirements](./PRD.md) - features, target audience and product scope.
- [System architecture](./ARCHITECTURE.md) - architecture and integrations.
- [UI/UX design](./DESIGN.md) - visual design and interaction guidance.
- [Development rules](./RULES.md) - coding conventions and implementation guidance.
- [Agent memory](./MEMORY.md) - project history, gotchas and AI developer context.
- [Task backlog](./TASKS.md) - roadmap and technical debt.
- [Validation notes](./docs/VALIDATION.md) - automated and browser checks, plus known validation limits.
- [Image credits](./IMAGE-CREDITS.md) - image sources and attribution notes.

## Run the app locally

### Prerequisites

- Git
- Node.js 22.13 or newer (Node.js 24 LTS is suitable)
- npm, included with Node.js

No Android Studio, database server or API key is required for the local demo.

### Install and start

Clone the repository, install dependencies, and start the development server from the project directory:

```sh
git clone https://github.com/rautsonu1050/YATRA-AI.git
cd YATRA-AI
npm install
npm run dev
```

Open the local URL printed by Vite in your browser. Keep the terminal running while you use the app. Stop the server with `Ctrl+C`.

The `predev` script applies included migrations to a local SQLite database. Trips, bookings, expenses and business changes persist across page refreshes and server restarts. Local database state lives under `.wrangler/state`; keep it if you want to preserve local demo data. To apply migrations manually, run `npm run db:local`.

On Windows, if PowerShell blocks `npm.ps1`, run `npm.cmd install` and `npm.cmd run dev`, or use Command Prompt. The development command is cross-platform. The supplied production build scripts target Linux; use WSL for production builds on Windows.

## Explore the demo

Use the menu beside the profile avatar to select a demo role. Each demo workspace is isolated from other users.

- **Traveler:** plan a trip, open My Trips, edit an itinerary, try a recovery scenario, book a sample stay, record expenses and explore the travel tools.
- **Business:** select an existing verified sample business, create or edit an offer, pause it, or register another business for review.
- **Admin:** review partner applications, approve, reject or request more information, inspect stored travel analytics and provider configuration.
- **Tourism Authority:** view analytics and integration status. This role cannot approve businesses.

New demo workspaces receive a sample Delhi trip and clearly identified sample businesses. Sample prices, venue hours, accessibility information and inventory are not live provider facts.

## Features and workflows

| Area | Behavior |
| --- | --- |
| Trip planner | Nine-step preference form; 11 destinations; validated dates and group size; deterministic fallback; optional structured Gemini plans. |
| Itinerary | Add, remove, replace, complete, change time and optimize a day; opening-hour checks; saved edits; version conflicts rejected. |
| Recovery | Twelve incident types; fastest, cheapest and balanced previews; explicit approval before application; changes only affect the selected day; cost delta and applied total agree. |
| Bookings | Stay and experience checkout; server-calculated prices; room count; demo payment; optional Razorpay test payment verification; persistent booking references and QR passes. |
| Cancellation | Demo cancellation removes the associated expense; repeated cancellation and confirmation are idempotent. |
| Budget | Saved manual expenses, booking-linked expenses, category totals, reserves and remaining budget. |
| Discovery | City, category, dietary and stay filters; favorites; place details; local partner offers. |
| Map | Leaflet/OpenStreetMap fallback; optional Google Maps and Routes; saved routes; approximate connections clearly identified. |
| Travel tools | Auto-fare illustration, address parser, Hindi phrasebook, currency conversion, cost estimator, street guide, demo flight and rail search. |
| Heritage | Browser audio narration, saved progress, transcript, trivia and heritage stamps; optional Hindi translation and image recognition through Gemini. |
| Business | Registration, private document upload, verification status and notes, offers, edit/pause/reactivate and recorded traveler interest. |
| Admin | Role-restricted partner review, stored itinerary analytics, hidden-gem share and integration status. |
| Account | Saved travel preferences, onboarding, in-app notifications, emergency contact, offline itinerary text; optional Supabase email/Google authentication. |

## Project structure

```text
app/                 App Router pages, API route and shared stylesheet
src/features/        Traveler, booking, tools, heritage, business, admin and account screens
src/components/      Shared YATRA controls and navigation
src/server/          Authentication, D1 persistence, API actions, trip/recovery engine and providers
src/data/            Imported catalog and destination definitions
src/lib/             Types, validation, browser helpers and formatting
components/ui/       Retained shadcn primitives
worker/              Cloudflare Worker entry
public/              Local photographs and vendored map/QR libraries
 db/                  Drizzle schema
 drizzle/             Generated migrations
scripts/             Build helpers and automatic local database setup
tests/               Engine, API, database behavior, UI primitive and build-artifact checks
```

Persistence uses 13 relational D1/SQLite tables. Itinerary days and items are stored separately from trip metadata. Booking and expense writes are batched, and trip edits use version-checked atomic batches. Business documents use private R2 storage. Server code validates roles, ownership and write origins.

## Development and contribution guidelines

Use these guidelines when changing the project so that demo behavior, data integrity and provider boundaries remain clear:

1. **Follow the existing structure.** Put domain-specific screens and behavior in `src/features/`, shared controls in `src/components/`, server-side actions and provider integrations in `src/server/`, and shared types, validation and browser utilities in `src/lib/`. Check for an existing helper or pattern before introducing a parallel implementation.
2. **Use TypeScript and validate data at boundaries.** Avoid `any`. Validate API input and data received from external providers with the project's Zod schemas and preserve typed contracts between the client and server.
3. **Keep authority on the server.** Do not rely on client-provided roles, prices, ownership or payment status. Enforce role, resource ownership and write-origin checks on the server for sensitive actions. Keep secret keys in environment configuration; never put server secrets in browser code or commit `.env`/`.dev.vars` files.
4. **Preserve demo-first behavior honestly.** The app must remain useful without optional provider keys. Provide deterministic or clearly labeled demo fallbacks where appropriate, and never describe sample inventory, prices, payment, map routes or provider results as live or verified facts.
5. **Treat external integrations as optional and fallible.** Handle missing configuration and provider failures without making a successful live operation appear to have happened. Keep provider-specific behavior behind the existing server integration boundaries and use caching where the current provider utilities support it.
6. **Make database changes through the schema and migrations.** Update `db/schema.ts`, generate the migration with `npm run db:generate`, and commit the generated migration files and metadata with the schema change. Use `npm run db:local` to apply pending migrations locally; do not silently change existing persisted-data behavior.
7. **Keep UI changes accessible and responsive.** Follow established components and styles, preserve keyboard and semantic behavior, and check layouts at phone and desktop widths when changing a screen.
8. **Add focused tests for behavior changes.** Place tests alongside the existing test suite in `tests/`. Cover relevant validation, persistence, authorization and edge cases for the affected behavior rather than only testing the visual happy path.
9. **Run checks before submitting changes.** At minimum, run `npm run typecheck` and the relevant tests. Run `npm test` for the production build and complete automated suite; run `npm run lint` when making code changes.

Useful commands:

```sh
npm run dev          # Start the local development server
npm run typecheck    # TypeScript type check
npm run lint         # Run the configured lint command
npm run db:local     # Apply pending migrations to the local database
npm run db:generate  # Generate migrations from the Drizzle schema
npm test             # Build and run the complete automated test suite
```

## Configure optional providers

Copy `.env.example` to `.env` and add only the keys you intend to use. Restart the server after changing environment values. Alternatively use `.dev.vars`, supported by the Cloudflare runtime. Never commit either file. Hosted environment variables are configured separately through the hosting environment.

| Environment variable | Purpose |
| --- | --- |
| `DEMO_MODE` | Defaults to `true`. Set `false` only after real authentication and server-side roles are configured. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Supabase Auth project endpoint and publishable/anon key. Email/password, confirmation, recovery and Google PKCE are supported. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server-side trip generation, assistant, image understanding and Hindi translation. Choose a model available to your account. |
| `GOOGLE_MAPS_BROWSER_KEY` | Maps JavaScript browser key. Restrict it to your site origins and the required browser API. This is intentionally public in the map configuration response. |
| `GOOGLE_ROUTES_API_KEY` | Server-side route requests. Keep it secret. |
| `GOOGLE_PLACES_API_KEY` | Reserved configuration entry. Discovery currently uses the imported local catalog. |
| `AMADEUS_CLIENT_ID`, `AMADEUS_CLIENT_SECRET` | Amadeus test flight-offer search. Test inventory is labeled as sandbox data. |
| `RAIL_PROVIDER_URL`, `RAIL_PROVIDER_KEY` | Optional licensed rail-provider adapter described below. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | **Test keys only.** The public key must start with `rzp_test_`. Server verifies HMAC, payment/order association, captured status, amount and currency. |

Weather uses Open-Meteo and currency conversion uses ExchangeRate-API without application keys. Successful responses are cached. When unavailable, the UI labels fallback values as demo data. Map tiles also require internet access.

For Google login, enable the Google provider in Supabase and allow your exact `/auth-return` URL in Supabase's redirect configuration. Add your local development origin and deployed origin as appropriate. Account roles are loaded from the server's `users` table. Assign business/admin/authority roles using a trusted database administration workflow. The public app cannot promote a production user by changing a client-side value.

The optional rail adapter receives GET parameters `origin`, `destination` and `date` plus an Authorization bearer header. It must return:

```json
{
  "trains": [
    {
      "name": "Provider train name",
      "origin": "Mumbai",
      "destination": "Delhi",
      "departure": "2026-10-01T18:30:00+05:30",
      "duration": "12h 30m",
      "price": 1450
    }
  ]
}
```

## Service boundaries and limitations

Demo bookings do not reserve a real room, buy a transport ticket or issue an attraction admission ticket. No live money is charged by the default app. Razorpay sandbox refunds currently require action in the Razorpay test dashboard; the app does not claim a refund completed without verification. There is no production supplier-reservation or ticket-issuance adapter in this project.

Venue hours, prices, sample ratings and accessibility claims were imported from the provided project or added as clearly marked sample catalog entries. Many listing photographs show the destination rather than the individual property. Confirm essential arrangements with venues. The trip-health score is an illustrative planning score, not a medical or safety assessment. Map fallback lines are not road navigation. Sensor-dependent features need browser support and permission.

The local deterministic itinerary engine works without AI. Gemini, Supabase, paid mapping, rail-provider and Razorpay integrations require valid credentials and provider-side configuration. Their live end-to-end operation cannot be verified without those credentials.

## Testing and validation

Run a type check and the complete test suite with:

```sh
npm run typecheck
npm test
```

`npm test` runs the production build and all tests in `tests/*.test.mjs`. The domain tests use an in-memory SQLite adapter with the actual schema and API controller. They do not contact external payment or identity providers. Browser QA covers the running local app separately. See [docs/VALIDATION.md](./docs/VALIDATION.md) for checked workflows and remaining provider limitations.

To create a schema migration, update `db/schema.ts` and run `npm run db:generate` on Linux/WSL. Commit the generated SQL and migration metadata. `npm run db:local` applies pending local migrations. Hosted deployments apply the packaged migrations.

## Deployment

### Vercel (Nitro + Vite + Vinext)

`vercel.json` configures `"framework": null` and `"buildCommand": "DEPLOY_TARGET=vercel NITRO_PRESET=vercel npm run build"`, outputting the Vercel Build Output API v3 bundle to `.vercel/output`.

For durable production persistence on Vercel, configure either:

- **Cloudflare D1 HTTP API:** `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_API_TOKEN`
- **Turso / libSQL:** `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
- **Cloudflare R2 (S3 API, optional for persistent document/offer uploads):** `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT` (or `CLOUDFLARE_ACCOUNT_ID`)

When no remote database is configured, Vercel demo/preview deployments fall back to ephemeral SQLite in `/tmp`.

### Cloudflare Workers

Default `npm run build` compiles the Cloudflare Worker and client bundle into `dist/` using `@cloudflare/vite-plugin` and `.openai/hosting.json` (`DB` D1 binding and `BUCKET` R2 binding).
