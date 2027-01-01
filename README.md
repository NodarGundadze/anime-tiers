# Anime Tiers

A desktop workspace that imports public AniList anime lists. It runs in the browser and sends read-only queries to AniList. No AniList account credentials or app server are needed.

## Run locally

Use a recent Node.js installation with npm. In PowerShell, run the following commands from this folder.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [Anime Tiers](http://127.0.0.1:5173/). The interface needs a viewport at least 960 CSS pixels wide. For a static production build, run `npm.cmd run build` and serve the generated `dist` directory at the site root.

## Rank anime

1. Enter a public username. The default selection includes Watching, Completed and Rewatching when available. Choose additional lists or custom lists, then click **Start ranking**.
2. Drag cards onto rows. Click a card to read the full synopsis and choose a tier. **Skip** moves undecided titles to the Skipped tab.
3. Drag posters to rearrange them. Click a poster number and enter a new position. Enter or leaving the field confirms the change. Escape cancels. Positions are per tier and clamp to the first or last available slot.
4. Drag a poster back to the collection to unrank it. Click the tier label to rename, recolor, move, clear or delete the row. The grip on the right also reorders rows.
5. Drag the divider or use the gear to adjust the workspace. Double-click the divider to reset the split.


## Saved data

IndexedDB keeps one board per imported profile, plus the last active profile and display settings. Use the **same browser profile and exact address** each time. Switching from 127.0.0.1 to localhost, changing ports or moving to a deployed site gives you separate storage. Clearing the site's data deletes your rankings. Phase 1 has no cloud sync or backup export.

The app restores local progress on startup. Refresh requests fresh list data and keeps ranked IDs, even when a title is no longer on a selected list. Removed titles retain a last-known record on the board. The importer handles paged responses, deduplicates by media ID and flags AniList's 11,000-entry collection limit.

## Test

```powershell
npm.cmd test
npx.cmd playwright install chromium --only-shell
npm.cmd run test:e2e
```

Browser tests run against the compiled app at 127.0.0.1 port 4173 with simulated API responses. To run the optional read-only live test with a temporary Chromium profile, use the following PowerShell commands.

```powershell
$env:ANILIST_TEST_USER = Read-Host 'Public AniList username'
npm.cmd run test:e2e -- tests/live.spec.ts
Remove-Item Env:ANILIST_TEST_USER
```

The live check verifies import, artwork, placement, refresh and a full browser restart. It does not modify the AniList profile.

The [artwork notes](docs/artwork.md) include the original illustration prompt.
