# Optional cloud setup

The front end runs without a cloud connection. Account sync and revocable links require a dedicated Supabase Free project and a registered AniList OAuth client.

## Free-only constraint

Verify the organization is on **Free** and has a free project slot available or an existing dedicated Free project. Check the cost estimate before provisioning. Stop if the plan, price or remaining slots cannot be verified or any charge, trial or billing details would be required. Never upgrade or enable paid usage. Keep the client unconfigured when a Free project is unavailable. [Supabase cost controls](https://supabase.com/docs/guides/platform/cost-control) describe Free plan usage restrictions. Monitor the dashboard and keep local backups.

## Configure before publishing

1. Create the Anime Tiers client in [AniList developer settings](https://anilist.co/settings/developer). The exact redirect is `https://nodargundadze.github.io/anime-tiers/`, including the trailing slash. This must match the site in `supabase/functions/tiers/handler.ts`. See the [AniList authorization code flow](https://docs.anilist.co/guide/auth/authorization-code).
2. Apply `supabase/migrations/20270102010708_anime_tiers.sql` once to the verified Free project. The app uses a private schema and one service-role RPC. Browser database roles have no access. The migration does not modify existing app tables.
3. In the project's Edge Function secrets, set `ANILIST_CLIENT_ID` and `ANILIST_CLIENT_SECRET`. The function reads the database credentials from its Supabase environment. Keep all secrets out of the repository, build variables prefixed with VITE, chat and logs.
4. Deploy the `tiers` Edge Function with its schema, handler and Deno import map. The config disables the gateway Supabase JWT check because the function handles AniList authorization and validates its own session for private actions. The public routes provide client configuration, login and snapshot lookup by random ID. The handler restricts browser origins to the published GitHub Pages origin.
5. The published GitHub Pages address uses the public project URL in `src/cloud/client.ts`. Other hosts default to local storage. To use another project, set only `VITE_SUPABASE_URL=https://PROJECTREF.supabase.co` in the ignored `.env.production.local` before running `npm.cmd run build`. A change of hosting origin requires updating both the OAuth client and handler. Signed-out visitors see login controls once the function returns a valid client ID and matching redirect. Reload after saving the secrets.
6. Verify sign-in, account identity, sync, revocation and sign-out on the deployed origin. Local tests use simulated external services and cannot verify provider registration or live credentials.

## Behavior

The app validates browser OAuth state. The function exchanges an authorization code, looks up AniList Viewer and discards the provider token. The browser keeps an opaque ticket in session storage. The database stores its digest with a 12-hour expiration. Sign-out revokes the current ticket. Closing a tab leaves IndexedDB rankings available on that device.

Sync is opt-in per session and limited to the verified profile. The client sends a versioned library of named boards, IDs, source group selections and appearance preferences. Image files, synopses, scores and undo history stay out of the cloud document. Public shares are separate snapshots. A portable link has no server-side record.

Changes save locally first. A short delay batches remote writes. The app checks for updates on returning to the tab, reconnecting or choosing **Sync now**. A database revision check rejects concurrent writes. When copies diverge the app pauses and offers to replace one whole library with the other. Export JSON first if both contain important edits. Check the sync indicator before closing the tab.

## Verification

`npm.cmd test` exercises the actual SQL migration on disposable local PostgreSQL through PGlite and tests the handler with mocked HTTP services. `npm.cmd run test:cloud` builds into an ignored temporary directory and exercises two isolated browser sessions against mocked endpoints. Neither test needs credentials or a hosted project.
