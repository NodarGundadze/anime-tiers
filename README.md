# Anime Tiers

A desktop workspace for ranking anime, manga and characters. Public profile imports, local ranking, backups and portable sharing work without an account or an app server. AniList access is read-only.

## Run locally

Use a recent Node.js installation with npm. In PowerShell, run the following commands from this folder.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [Anime Tiers](http://127.0.0.1:5173/). The interface needs a viewport at least 960 CSS pixels wide. For a static production build, run `npm.cmd run build` and serve the generated `dist` directory. Assets use relative paths for GitHub Pages.

## Start a collection

Choose a source on the welcome screen or open **Collections** in the top right of the workspace. The list on the left reopens saved collections without fetching them again. Each collection has its own rankings and settings.

- **AniList Profile** imports a public profile. Only a verified AniList account can enable private sync for its own lists.
- **Top Lists** starts a standalone anime, manga or character chart. Choose a preset or enter a size from 1 to 20,000. Anime and manga support score, popularity and favorites with optional genre, format and release year filters. Characters use favorites. Choose **List order** to see the original chart order. Refresh fetches the same chart filters again and keeps ranked entries even when they drop out.
- **Import File** accepts an [export from MyAnimeList](https://myanimelist.net/panel.php?go=export) in XML or gzip-compressed XML up to 32 MB unpacked. Choose one anime or manga file. The browser matches titles with AniList by media type and ID. File contents, including scores and progress, stay in the browser. Match unresolved titles with an AniList URL or ID in the preview or from the unmatched count after import. Choose the statuses to rank before starting.

Top Lists and file imports are local collections. Each import creates a separate copy. You can export JSON or PNG and create portable links. A portable link includes the tier list name, tier labels and ranked IDs, so review names before sharing.

## Rank anime

1. Enter a public username. The default selection includes Watching, Completed and Rewatching when available. Choose additional lists or custom lists, then click **Start ranking**.
2. Drag cards onto rows. Click a card or ranked poster to see its genres, read the full synopsis and choose a tier. **Skip** moves undecided titles to the Skipped tab.
3. Drag posters to rearrange them. Click a poster number and enter a new position. Enter or leaving the field confirms the change. Escape cancels. Positions are per tier and clamp to the first or last available slot.
4. Drag a poster back to the collection to unrank it. Click the tier label to rename, recolor, move, clear or delete the row. The grip on the right also reorders rows.
5. Use **Undo** and **Redo** for the last 100 changes to the current list, including moves, skips, tier edits and resets. History starts over when you switch lists or profiles, refresh AniList data or reload the app.

## Collection and layout

**Find ranked** above the board searches every tier in the current list. Type a name to highlight the poster and see its tier and position. Use the arrows to cycle through matches. Click the result to bring it back into view. You can also open ranked matches from the collection search. The two searches work independently so you can keep a card in view for comparison.

Search Romaji, English and native titles. Sort by title, personal score, popularity or release date. Use the arrow to reverse ordering. Shuffle temporarily randomizes the remaining titles. Choose a sort order to end shuffle. Focus mode shows one anime at a time with tier buttons and **Skip**.

The play button appears when AniList lists a supported trailer. Clicking it loads the host's player. Use the external link if the host restricts embedded playback.

Drag the divider to resize either side and double-click to reset the split. Open **Settings** to swap or collapse panels, use compact cards, choose a theme and customize sizes, colors, title language and card details. Sizes default to automatic. Each tier can override the minimum row height. Use the expand icon to show only the tier list.

## More ranking modes

In **Tier library → New tier list**, choose Anime, Manga or Characters. Select an existing list as a tier template to reuse its labels, colors, heights and row order with empty tiers. The chart button shows ranking progress and the distribution across tiers.

From an anime collection, create a character list and choose **Add characters**. Pick a single title or **Select multiple**, then **Load all** to fetch every cast page. Uncheck **Main characters only** to include supporting roles. A public AniList profile also lets you load all favorite characters. You can cancel and resume in the same dialog. **Add selected** saves your choices. Overlapping casts share one card per character. Use **Lists** to filter by source. Biographies are collapsed to avoid spoilers.

Manga lists use your public entries. Search with the book button to add other manga, even if the imported manga collection is empty. Chapters replace episode counts. Manga, characters and anime have separate catalogs.

## Sharing and comparing

**Share tier list** creates a read-only snapshot of the active list name, type, tier labels, colors, height overrides and ranked IDs in order. Shared views automatically load titles and posters from AniList in groups of up to 50. If loading stops, **Retry** resumes at the interrupted group. Scores, profile ID, skipped items, source lists and other boards are excluded. The name and labels are visible to anyone with the link.

- A portable link stores the snapshot in the URL fragment. It cannot be revoked. Large lists may exceed the size limit. A localhost link only works with a local server at that address. Generate links from a published Phase 3 site to share with friends.
- With cloud access, create and revoke short snapshot links from the same dialog. Revocation stops future retrieval and cannot erase previous copies.
- Open a shared list and select a local list of the same type in **Compare with**. The comparison matches IDs and shows both tier names and positions without modifying either list.

## Saved data

Click the tier list name to switch, create, rename, duplicate or delete lists. New lists start with empty tiers. A duplicate also copies the rankings, skipped titles and custom tiers. Display preferences apply across lists.

IndexedDB keeps each profile's lists, the last active profile and display settings in the current browser. Use the **same browser profile and exact address** each time. Switching from 127.0.0.1 to localhost, changing ports or moving to a deployed site gives you separate storage. Clearing site data deletes your local rankings.

Phase 1 saves open as **My tier list**. Refresh once for native titles, popularity, precise release dates and trailers. Refresh keeps ranked titles on all lists for that profile, even if an entry disappears from AniList. The importer handles paged responses, deduplicates by media ID and flags AniList's 11,000-entry collection limit.

## Export and restore

- **Export → JSON backup** downloads the active list, including the collection ID, list selections, tier names, colors, height overrides, ranked titles and positions, and skipped IDs. Back up each list separately. To restore, reopen the same profile or recreate the matching chart or MAL collection, choose **Import JSON** in the tier list menu and select the file. It opens as a separate list. Keep your original MAL export for scores and progress. JSON backups omit display preferences and undo history.
- **Export → PNG image** defaults to **Single image** for the entire board. Use the **Columns** slider or type a number from 1 to 50 to set how many posters fit across each tier. This only changes the export. The size readout shows the actual dimensions. Very tall images scale down proportionally to stay under 32,768 pixels high. Choose more columns or **Separate parts** to retain the selected width. Download each numbered part using the button. You can include the list name, username or collection name, poster titles and empty tiers. Missing covers are replaced by their titles.

## Optional cloud functions

See the [free-only deployment notes](docs/cloud.md). Cloud sign-in is disabled without a configured backend. Enabling sync stores all lists for the verified profile, their selections and settings, independently of public sharing. Signing out leaves a local copy on the device.

## Test

```powershell
npm.cmd test
npx.cmd playwright install chromium --only-shell
npm.cmd run test:cloud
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
