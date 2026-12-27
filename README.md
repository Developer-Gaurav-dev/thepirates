# GRAND LINE

**A self-hosted-friendly movie, TV and anime discovery workspace.**

GRAND LINE brings catalogue discovery, personal watchlists, profiles, viewing history and recommendations into one responsive interface. It is built as a full-stack web application with a React/Vite frontend, a Node.js API service, and Supabase-backed account and application data.

> **Project status:** Actively developed. This repository contains the application source and automated checks. Production credentials, third-party provider availability and deployment configuration are environment-specific and are not included.

[Live application](https://qwertycodex.vercel.app) · [Source code](https://github.com/Developer-Gaurav-dev/thepirates) · [Issues](https://github.com/Developer-Gaurav-dev/thepirates/issues) · [Contributors](https://github.com/Developer-Gaurav-dev/thepirates/graphs/contributors)

## Why this project exists

The goal is to make it easier to explore films and series, keep track of what matters to each viewer, and provide a coherent experience across devices. The project also serves as a practical learning and engineering effort around full-stack application architecture, authentication, data modeling, API integration, testing and deployment.

## Features

- **Discovery:** Search and browse movie and TV metadata, with genre, language, year and sorting controls.
- **Profiles:** Multiple profiles under an account, with profile-specific viewing history and preferences.
- **Watchlists:** Account-backed saved titles that synchronize across devices.
- **Watch progress:** Persisted progress and episode-aware navigation where supported by the application and upstream metadata.
- **Recommendations:** Profile-aware recommendations using viewing activity, genres, language preferences, ratings and explicit feedback.
- **Spotlight:** Curated featured titles and configurable homepage presentation.
- **Administration:** Owner/admin tools for member management, content controls and usage analytics.
- **Responsive interface:** Mobile navigation, keyboard focus support, reduced-motion behavior, artwork fallbacks and selectable themes.
- **Resilient data loading:** Paginated catalogue requests, bounded concurrency, retry handling and protection against stale search responses.

Feature availability can depend on the configured Supabase schema and third-party metadata services. See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for implementation notes and known limitations.

## Screenshots

Screenshots are not currently maintained in this repository. Contributions that add current, non-sensitive screenshots of the public interface are welcome.

## Architecture

```text
Browser
  |
  v
React 19 + Vite frontend
  |
  | same-origin /api/* requests
  v
Vercel rewrite / API proxy
  |
  v
Render Node.js service
  |-- render-api/       HTTP route handlers
  |-- server/           shared server logic and Render entry point
  |
  | service-role access (server only)
  v
Supabase
  |-- Auth / member records
  |-- profiles, watchlists and viewing data
  |-- recommendation and Spotlight data

External metadata: TMDb and Cinemeta
```

### Technology

| Area | Technology |
|---|---|
| Frontend | React 19, Vite 8, JavaScript, CSS |
| API runtime | Node.js, native HTTP server |
| Authentication and database | Supabase |
| Movie/TV metadata | TMDb; Cinemeta for supplementary catalogue data |
| Frontend hosting and routing | Vercel |
| API hosting | Render |
| Automated tests | Node.js test runner, Playwright |
| CI | GitHub Actions |

The browser communicates with the API through same-origin routes. The Vercel rewrite forwards `/api/*` requests to the Render service. Supabase service-role credentials and metadata API tokens must remain on the server and must never be exposed through Vite client-side variables.

## Getting started

### Requirements

- Node.js **22.12 or newer** (the package also declares supported Node 20.19+ releases).
- npm.
- A Supabase project for authenticated application features.
- A TMDb API bearer token for live metadata requests.

### Install and run

```bash
git clone https://github.com/Developer-Gaurav-dev/thepirates.git
cd thepirates
npm ci
npm run dev
```

Vite starts the frontend development server. To run the Node API locally, configure the server environment variables below and run:

```bash
npm start
```

### Environment variables

Copy `.env.example` as a reference and configure these values in the server environment (for example, Render's environment settings):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key |
| `TMDB_BEARER_TOKEN` | Server-side TMDb API token |
| `FRONTEND_ORIGINS` | Comma-separated exact frontend origins allowed by the API |

Use your own project values. Do not commit secrets, paste them into issues, or prefix server secrets with `VITE_`. The service-role key bypasses normal row-level security protections and must never reach the browser.

### Database setup

SQL setup and incremental migrations are in [supabase/](./supabase/). Review the scripts and apply the required schema to your own Supabase project before enabling the corresponding features. The repository includes schema files for accounts, watchlists, profiles, recommendations, Spotlight, watch progress, content controls and related hardening.

Database changes are not automatically applied by the frontend. Back up important data, review each SQL script, and test migrations against a non-production project before applying them to production. See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for additional rollout context.

## Development and validation

Useful scripts from `package.json`:

```bash
npm test             # Node.js unit and API tests
npm run build        # Production frontend build
npm run check        # Unit/API tests followed by production build
npx playwright install chromium
npm run test:browser # Browser smoke tests
```

The Playwright suite uses controlled test fixtures and mocked APIs for repeatable UI-flow checks. A passing mocked test does not establish that production credentials, external metadata providers, third-party embeds or a live deployment are working.

GitHub Actions runs the repository's configured checks on pushes and pull requests. See [the workflow](./.github/workflows/check.yml) for the exact commands.

## Contributing

Contributions are welcome, especially focused bug fixes, accessibility improvements, test coverage, documentation and maintainability work.

1. Check existing [issues](https://github.com/Developer-Gaurav-dev/thepirates/issues) before starting substantial work.
2. For larger changes, open an issue first to discuss the proposed approach.
3. Fork the repository and create a descriptive feature branch.
4. Keep changes scoped and avoid committing credentials, personal data, generated build output or unrelated formatting changes.
5. Add or update tests for behavior changes.
6. Run `npm run check` and, where relevant, `npm run test:browser`.
7. Open a pull request describing the problem, the implementation, test results and any database/environment changes.

Please include reproduction steps for bug reports. Never include passwords, access tokens, service-role keys, private user information or production database exports in issues or pull requests.

A dedicated `CONTRIBUTING.md` and issue templates have not yet been added; until then, use the workflow above and the GitHub issue tracker.

## Security

Please do not report exploitable vulnerabilities in public issues. Contact the repository owner privately through the contact method listed on the GitHub profile. Include a clear description and reproduction steps, and avoid accessing or modifying other people's data.

Security-sensitive configuration must remain server-side. Authentication, authorization and data access should be enforced by API handlers and database policies, not by hiding frontend controls. The project has security-related checks and SQL hardening scripts, but these do not constitute a third-party security audit.

## Known limitations

- Catalogue coverage, metadata quality and availability depend on external providers and their terms.
- Search filters and sorting may apply to the titles currently loaded rather than the complete upstream catalogue.
- Third-party embedded players are outside this project's control. Their uptime, behavior, availability and rights are determined by their respective providers.
- Browser storage and cached data are subject to browser limits and device behavior.
- Automated tests use fixtures for many external integrations; live provider and production deployment checks must be performed separately.

GRAND LINE does not host or distribute movie or television files. Users and operators are responsible for ensuring that their use of external services and any content they access complies with applicable laws and provider terms.

## Acknowledgements

- [TMDb](https://www.themoviedb.org/) for movie and television metadata. This product uses the TMDb API but is not endorsed or certified by TMDb.
- [Supabase](https://supabase.com/) for authentication and database infrastructure.
- [Vite](https://vite.dev/), [React](https://react.dev/) and the open-source ecosystem used by this project.

## Contributors

Thanks to everyone who contributes code, documentation, testing, bug reports and feedback.

See the automatically maintained [GitHub contributors graph](https://github.com/Developer-Gaurav-dev/thepirates/graphs/contributors) for contribution history. This section intentionally does not list people manually or claim contributions that are not reflected in the repository.

## License

**No open-source license is currently included in this repository.** Until a license is added by the project owner, the source is publicly visible but should not be assumed to be available for reuse, modification or redistribution. If the project is intended to accept open-source contributions and external reuse, the owner should choose and add an appropriate license after considering the project's dependencies, assets and intended terms.
