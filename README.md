# QWERTY — Netflix-style discovery + Nxsha embeds

React + Vite movie, TV and anime discovery app with route-based detail pages, a local watchlist, a Cinemeta catalogue cache and documented Nxsha iframe embeds.

## Requirements

- Node.js 22.12+ (or Node.js 20.19+)
- npm

## Run locally

1. Extract this project and open the `QWERTY-Takeover` folder in VS Code.
2. Open Terminal in that folder.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open the local URL printed by Vite (usually `http://localhost:5173`).

## Useful commands

```bash
npm test       # focused route, identity and storage tests
npm run build  # production build
npm run check  # tests followed by production build
```

## Direct title URLs

- Movie: `http://localhost:5173/movie/550`
- TV show: `http://localhost:5173/tv/1399`
- TV episode: `http://localhost:5173/tv/1399/1/1`

IDs may be numeric TMDb IDs or valid IMDb IDs (`tt...`). Movie and TV identities are kept separate even if their numeric IDs match.

## Catalogue data

The app starts with a small curated list and fetches up to 100 movie and 100 series metadata entries from the public Cinemeta catalogue. Data is cached in localStorage. This is not a complete copy of Nxsha's catalogue. The Nxsha embed documentation provides player URL formats, but no official catalogue/search API or bulk export has been confirmed.

## Nxsha playback

- Movie: `https://nxsha.space/embed/movie/{TMDB_OR_IMDB_ID}`
- TV episode: `https://nxsha.space/embed/tv/{TMDB_OR_IMDB_ID}/{SEASON}/{EPISODE}`

The player is displayed in an iframe. Availability depends on Nxsha and its upstream providers. Only embed content you are authorized to access or make available; access to an embed service does not grant rights to the underlying media.

## Deployment

The included `vercel.json` and `public/_redirects` send application routes to the SPA entry point so direct links such as `/movie/550` can work after deployment.

## Current status

See [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) for completed work, verification and known limitations.


## Large catalogue target

QWERTY now has an application catalogue capacity target of **999,999 entries**. This is a ceiling, not a fabricated live count or a guarantee that Cinemeta/Nxsha contains that many titles. The app loads the first catalogue batches and provides on-demand pagination for additional real source results. Each batch is deduplicated using media-type-qualified identity and cached locally. Movies and series can be paginated separately; Anime views can request both types. The source may return fewer titles, stop paging, or be unavailable.

Current source: Cinemeta's public catalogue endpoint. Nxsha's embed integration remains a playback URL integration, not a full catalogue API. A complete Nxsha catalogue mirror still requires an authorized official feed/API and terms permitting external display.


## Private invite-only access (new)

QWERTY now includes an invite-only login gate and an owner-only access panel. There is no public sign-up route. Authentication and member administration run through Vercel serverless functions backed by Supabase Auth and a private `qwerty_members` table.

### One-time setup

1. Create a Supabase project.
2. Open Supabase **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
3. In Supabase **Authentication → Users**, create your owner user with an email in this exact format: `yourchosenid@login.qwerty.invalid`. Confirm it and copy its UUID.
4. Uncomment the bootstrap SQL at the bottom of `supabase/schema.sql`, replace the UUID and username, and run it. Use the same username as the email prefix.
5. In Vercel → Project → Settings → Environment Variables, add:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never use a `VITE_` prefix)
6. Deploy the project. Install dependencies with `npm install` before building.

### Owner workflow

Log in using the owner ID and password. Open **Manage access** to create friend IDs and passwords, disable/restore accounts, and inspect the member list. Friend passwords must be at least 12 characters. Share credentials privately.

### Security notes

- No public registration endpoint exists.
- Passwords are handled by Supabase Auth and are not stored in QWERTY's member table.
- Session tokens are stored in `HttpOnly`, `Secure`, `SameSite=Strict` cookies.
- Admin APIs check the authenticated user's active owner role server-side.
- The service-role key belongs only in Vercel server environment variables.
- This protects access to the QWERTY website. It cannot prevent a user from sharing a third-party player URL or bypassing Nxsha directly; the upstream media provider controls that content.
- This initial version does not yet include automated brute-force throttling beyond Supabase Auth's own protections. Add edge/WAF rate limits before opening access beyond a small trusted group.
- Local Vite preview alone does not provide the `/api` serverless functions; deploy to Vercel for end-to-end authentication testing.
