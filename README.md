# GRAND LINE

A cinematic movie, TV, and anime discovery workspace.

Grand Line brings discovery, personalized recommendations, profiles, and cross-device watchlists together in one responsive experience. It is built with React and Vite, uses Supabase for account and saved-data services, and integrates TMDb for catalogue metadata with Cinemeta as an additional browse source.

> **Project status:** Active development. Some integrations depend on external services and configured credentials. Third-party playback availability is not guaranteed.

## Features

- **Movie and TV discovery** — Search independently across movie and television catalogues, with pagination, genre, language, year, and sorting controls.
- **Personalized recommendations** — Profile-specific recommendations informed by viewing history, genre and language preferences, ratings, popularity, and explicit feedback.
- **Profiles** — A protected Main Profile and secondary profiles with separate viewing histories and profile-level controls.
- **Synced watchlists** — Save titles to an account and access them across devices, with explicit import of legacy browser saves.
- **Title and episode navigation** — Direct movie, show, and episode routes, episode guides, saved IMDb navigation, and recently opened titles.
- **Responsive experience** — Mobile navigation, keyboard focus support, reduced-motion behavior, theme preferences, and artwork fallbacks.
- **Resilient catalogue loading** — Progressive loading, bounded concurrency, per-source retry behavior, and stale-response cancellation.
- **Automated checks** — Unit/API tests, production-build checks, and browser tests using deterministic mocked APIs.

## Technology

| Area | Technology |
| --- | --- |
| Frontend | React 19, Vite 8 |
| Styling and icons | CSS, Lucide |
| Authentication and data | Supabase |
| Catalogue metadata | TMDb, Cinemeta |
| Hosting and server APIs | Vercel |
| Testing | Node.js test runner, Playwright |

## Architecture at a glance

- `src/` contains the React application, UI, styles, and client-side application logic.
- `api/` contains server-side API handlers.
- `server/` contains shared server-side logic used by API handlers.
- `supabase/` contains database schema, migrations, and verification SQL.
- `test/` contains unit and API tests.
- `e2e/` contains browser smoke tests.
- `.github/` contains repository automation and CI workflows.

The frontend is a Vite single-page application. Vercel serves the frontend and server-side API routes. Supabase stores account-related data, access rules, profiles, watchlists, and recommendation data. Keep privileged credentials on the server; never expose service-role keys or provider tokens through client-side variables.

## Getting started

### Requirements

- Node.js **22.12 or newer** (Node 24 is used in CI).
- npm.
- A Supabase project and the required server-side provider credentials for a fully configured deployment.

### Install and run the frontend

```bash
git clone https://github.com/Developer-Gaurav-dev/QWERTY.git
cd QWERTY
npm ci
npm run dev
```

Vite serves the frontend locally. The app's real authentication and provider-backed API flows require the server routes and their configured environment. For those flows, use a Vercel development or preview environment configured with the required services.

### Environment configuration

Configure these **server-side** environment variables in the relevant Vercel environments:

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role credential |
| `TMDB_BEARER_TOKEN` | Server-side TMDb API credential |

Never add real credentials to source control. Do not prefix privileged values with `VITE_`: Vite-prefixed variables are exposed to browser code. The committed `.env.example` contains placeholders only.

### Database setup

For a fresh Supabase installation, apply the SQL files in this order:

1. `supabase/schema.sql` — member table and owner-bootstrap guidance.
2. `supabase/online-status.sql` — member presence timestamp.
3. `supabase/api-hardening.sql` — shared login throttling and atomic permission replacement.
4. `supabase/watchlist.sql` — account watchlists.
5. `supabase/netflix-profiles.sql` — profiles and profile-scoped history.
6. `supabase/recommendations.sql` — recommendation feedback and cached recommendations.

For an existing installation, review each migration and the accompanying SQL comments before applying it. Apply the profile migration before the recommendations migration. The project uses an owner-managed, invite-only account model; it does not provide public self-service signup. Follow the owner-bootstrap instructions in the schema rather than copying production account data into a development environment.

## Development and tests

```bash
npm run dev
npm test
npm run build
npm run check
npx playwright install chromium
npm run test:browser
```

The browser suite starts a built-app preview and uses deterministic mocked APIs. It covers key navigation, authentication states, search, watchlists, profile and settings flows, responsive behavior, and retry states. Mocked tests do not represent live provider availability or production-account behavior.

## Security notes

- Keep Supabase service-role credentials and provider tokens in server-side environment configuration only.
- The server enforces account access for protected APIs. Client-side content filters are a presentation feature, not a security boundary for public metadata or third-party URLs.
- Authentication, session, and request protections are implemented in the server/API layer; review the current SQL and API code before deploying your own instance.
- Use separate development and production Supabase projects. A preview connected to production can share account and saved data.
- Do not commit real user data, credentials, session cookies, or production exports. Report suspected vulnerabilities privately to the repository owner rather than publishing exploit details.

## Content, providers, and rights

Grand Line is a discovery interface, not a distributor or host of third-party media. Catalogue metadata and artwork are provided by external services and remain subject to their respective terms. Playback integrations, where present, are external and may be unavailable or change without notice.

Only access, link to, or distribute media that you are authorized to use. Users are responsible for complying with applicable laws, provider terms, and rights-holder requirements. Grand Line does not claim ownership of third-party titles, artwork, metadata, or player services.

## Contributing

Bug reports, reproducible issue reports, documentation improvements, and thoughtful feature proposals are welcome. Before opening a pull request:

1. Check existing issues to avoid duplicate work.
2. Describe the problem and the expected behavior.
3. Include clear reproduction steps and relevant screenshots or logs, with secrets and personal data removed.
4. Run `npm run check` and, where relevant, `npm run test:browser`.
5. Keep changes focused and explain any database or environment-variable changes.

**License status:** This repository does not currently contain a `LICENSE` file or declare an open-source license. Until the owner adds one, do not assume that public visibility grants permission to reuse, redistribute, or publish modified copies of the code. A license should be chosen and added before the project is presented as open source or accepts contributions intended for redistribution.

## Project notes

See [CHANGELOG.md](CHANGELOG.md) for recorded changes and [PROJECT_STATUS.md](PROJECT_STATUS.md) for implementation and validation notes.
