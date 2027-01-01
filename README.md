# Anime Tiers

A desktop workspace that imports public AniList anime lists. It runs in the browser and sends read-only queries to AniList. No AniList account credentials or app server are needed.

## Run locally

Use a recent Node.js installation with npm. In PowerShell, run the following commands from this folder.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [Anime Tiers](http://127.0.0.1:5173/). The interface needs a viewport at least 960 CSS pixels wide. For a static production build, run `npm.cmd run build` and serve the generated `dist` directory. Assets use relative paths for GitHub Pages.

## Rank anime

1. Enter a public username. The default selection includes Watching, Completed and Rewatching when available. Choose additional lists or custom lists, then click **Start ranking**.
2. Drag cards onto rows. Click a card to read the full synopsis and choose a tier. **Skip** moves undecided titles to the Skipped tab.
3. Drag posters to rearrange them. Click a poster number and enter a new position. Enter or leaving the field confirms the change. Escape cancels. Positions are per tier and clamp to the first or last available slot.
4. Drag a poster back to the collection to unrank it. Click the tier label to rename, recolor, move, clear or delete the row. The grip on the right also reorders rows.
5. Use **Undo** and **Redo** for the last 100 changes to the current list, including moves, skips, tier edits and resets. History starts over when you switch lists or profiles, refresh AniList data or reload the app.

## Collection and layout

Search Romaji, English and native titles. Sort by title, personal score, popularity or release date. Use the arrow to reverse ordering. Shuffle temporarily randomizes the remaining titles. Choose a sort order to end shuffle. Focus mode shows one anime at a time with tier buttons and **Skip**.

The play button appears when AniList lists a supported trailer. Clicking it loads the host's player. Use the external link if the host restricts embedded playback.

Drag the divider to resize either side and double-click to reset the split. Open **Settings** to swap or collapse panels, use compact cards, choose a theme and customize sizes, colors, title language and card details. Sizes default to automatic. Each tier can override the minimum row height. Use the expand icon to show only the tier list.

## Saved data

Click the tier list name to switch, create, rename, duplicate or delete lists. A new list starts with the active AniList selection and empty tiers. A duplicate also copies the rankings, skipped titles and custom tiers. Display preferences apply across lists.

IndexedDB keeps each profile's lists, the last active profile and display settings in the current browser. Use the **same browser profile and exact address** each time. Switching from 127.0.0.1 to localhost, changing ports or moving to a deployed site gives you separate storage. Clearing site data deletes your local rankings.

Phase 1 saves open as **My tier list**. Refresh once for native titles, popularity, precise release dates and trailers. Refresh keeps ranked titles on all lists for that profile, even if an entry disappears from AniList. The importer handles paged responses, deduplicates by media ID and flags AniList's 11,000-entry collection limit.

## Export and restore

- **Export → JSON backup** downloads the active list, including the profile ID, list selections, tier names, colors, height overrides, ranked titles and positions, and skipped IDs. Back up each list separately. To restore, open the same AniList profile, choose **Import JSON** in the tier list menu and select the file. It opens as a separate list. Display preferences and undo history stay local.
- **Export → PNG image** renders all tiers at the selected width, even those below the viewport. Choose whether to show the list name, username, poster titles and empty rows. Very large boards are divided into numbered parts. Click the download button for each part. Covers need network access. Missing covers are replaced by their titles.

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

To run all desktop browser checks, install the browsers with `npx.cmd playwright install` and run `npm.cmd run test:e2e -- tests/workspace.spec.ts --browser=all`.

The live check verifies import, artwork, placement, refresh and a full browser restart. It does not modify the AniList profile.

The [artwork notes](docs/artwork.md) include the original illustration prompt.
