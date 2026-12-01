# Steam Sorter

A plugin for [Millennium](https://steambrew.app). It adds your own numeric sort properties to the Steam library, such as "Rating" or "Rank".

<p align="center">
  <img src="docs/images/settings-properties.png" alt="Plugin settings: list of properties" width="320">
  &nbsp;
  <img src="docs/images/settings-collections.png" alt="Plugin settings: collections, new property, visibility toggles" width="305">
</p>

- Properties are created and renamed right inside Steam. You can have as many as you like.
- In each property, a game can have a whole number from 0 up, or no value at all.
- If a number is already taken by another game, the plugin asks what to do:
  - **Shift the rest (+1)**: every game with a value greater than or equal to the entered one gets +1, so the new value stays unique.
  - **Keep duplicates**: several games share the same number.
- Properties show up in the library's standard **"Sort by"** menu, next to "Alphabetical", "Hours played" and the rest.
- Games without a value go last. Games with the same value are sorted alphabetically.
- Any Steam collection (including "Favorites") can be ordered by hand, see [Custom collection sorting](#custom-collection-sorting).

## Custom collection sorting

<p align="center">
  <img src="docs/images/custom-sorting-dialog.png" alt="Custom sorting dialog for a collection" width="560">
</p>

1. Right-click a collection (its header in the left list or its tile) → **"Custom sorting"** (for one that is already set up: "Sorting: property"). Pick a property or create a new one named after the collection.
2. All games in the collection are numbered 1, 2, 3… right away: first the games that already had a value (in their order), then the rest alphabetically.
3. A game added to the collection goes to the end. A game removed from the collection loses its value, and the others shift up.
4. The sort button above the left game list (next to the "clock" and "play" buttons) turns on property order inside such collections. Other groups in the list ("Uncategorized" and so on) are left as they are. Right-click the button to open its settings.
5. While the button is on, games in such a collection can be dragged with the mouse right in the left list. A game takes the place of the one it is dropped on, and the numbers are recalculated. You can drag several selected games, and games from other collections: they are added to this collection at the chosen spot.

One collection uses one property, and one property drives only one collection. The list of these links is also in the plugin settings.

## Setting values

| Where | What to do |
|---|---|
| Right-click a game in the library | The **"Sorting"** submenu lists every property with the game's current values; clicking opens the editor. While there are no properties yet, it is a single item that opens the editor. Works for several selected games at once. |
| Game page | Click the **⇅** button next to ⚙ and ⓘ. The button shows the game's current values. |
| Steam → Millennium → Plugins → Steam Sorter | Create, rename, delete and reorder properties. The **"List"** button opens the property editor (see below). Collections with custom sorting are listed here too. |
| Left game list | In collections with custom sorting: drag and drop with the mouse. |

The "List" editor lets you:
- search for and add games;
- edit numbers (Enter or leaving the field saves the value);
- use the ▲▼ buttons to swap a game with its neighbor;
- **"Remove gaps"**: renumbers values consecutively, keeping the order and any duplicates;
- choose the sort direction:
  - "smaller first" suits ranks: 1, 2, 3…;
  - "bigger first" suits scores: 10, 9, 8…;
- get section headers in the grid for each value.

## Language and visibility

- The plugin uses the language selected in Steam: English, Russian, Ukrainian, German, French, Spanish, Portuguese (Brazil), Polish, Italian, Turkish, Chinese (Simplified), Japanese and Korean. Any other language falls back to English. Strings live in `frontend/locales/`, with `en.ts` as the reference.
- In the plugin settings ("Show in Steam" block) you can hide the button above the game list, the item in a game's right-click menu, the item in a collection's right-click menu, and the button on the game page.

## Installation

Requires **Millennium ≥ 3.6** and **Node.js ≥ 18**.

1. Install Millennium with the official installer:
   https://github.com/SteamClientHomebrew/Installer/releases/latest/download/MillenniumInstaller-Windows.exe
2. Build the plugin. With `output_path = "auto"` the builder puts `steam_sorter.star` into `Steam\millennium\plugins\` by itself:
   ```bash
   npm install
   npm run build
   ```
3. In Steam open **Steam → Millennium → Plugins**, enable **Steam Sorter** and reload the UI when Millennium prompts you.

To build the file without installing it, run `npx starlight pack --release -o dist`. This produces `dist\steam_sorter.star`.

## Where data is stored

- Data is stored in `%APPDATA%\SteamSorter\data.json`.
- On every save, the previous version of the file is copied to `data.json.bak`.
- Every change is also copied to the Steam UI's localStorage right away. If changes did not make it into `data.json` (the plugin backend did not respond, or Steam was closed right after an edit), they are picked up from there on the next launch and written to the file.
- When Steam starts, the plugin's Lua backend does not come up immediately, so reading `data.json` is retried until it responds (up to 2 minutes). Failed saves are retried as well.
- Rebuilding or reinstalling the plugin does not touch the file.
- Diagnostics are written to `%APPDATA%\SteamSorter\debug.log`.

## How it works

Millennium rewrites `steamui\sp.js` when Steam loads it. All replacements are described in [backend/patches.json](backend/patches.json):

| Patch | What it changes |
|---|---|
| `sort-comparator` | For our `eSortBy` values (≥ 10000), Steam uses our comparator. |
| `sort-options` | Adds the properties to the "Sort by" menu. |
| `sort-label` | Sets the name of the selected sort. |
| `grid-section-name` | Sets grid section headers, e.g. “No “Rating” value”. |
| `app-context-menu` | Adds an item to a game's right-click menu. |
| `app-page-button` | Adds a button to the game page. |
| `game-list-sort` | Sorts games of custom-sorted collections in the left list (`visibleRows`). |
| `game-list-sort-button` | Adds the sort button above the left list. |
| `game-list-row-drop` | Replaces the drop target of a left-list row so that dragging changes the order. |
| `collection-context-menu` | Adds "Custom sorting" to a collection's right-click menu. |

The grid and the left list re-sort right after a value changes: the code reads a MobX observable created by the same MobX instance Steam uses. Games being added to collections are tracked through an `autorun` from that same MobX.

### After a Steam update

Names in Steam's minified code change from build to build, so the patches use regular expressions without specific names. If something disappears after an update, check the patches:

```bash
npm run check-patches
```

The script runs the patches against the installed `sp.js` the same way Millennium does and checks the result's syntax. If a patch cannot find its spot, Millennium skips it, and the rest of Steam keeps working.

**Patch size is limited.** Millennium 3.6 passes the patch list to the `steamwebhelper` process through a pipe before it starts. If the list is larger than the pipe buffer (about 4 KB), the write blocks and Steam hangs with no window. That is why the patterns in `patches.json` are short and the patches call the plugin through the short alias `window.__ssrt`. `check-patches` enforces a 3000-byte budget.

## Limitations

- Sorting works in the library grid: on "Home", in collections and in "All games" via "Sort by". In the left list, the plugin only changes the order inside collections with custom sorting and only while the button is on; with "sort by recent" or without grouping by collections, Steam shows the list as usual.
- Drag-and-drop reordering works in the left list, not in the collection grid.
- If you disable the plugin while a custom sort is selected, Steam shows the games alphabetically and the sort label is empty. Pick any standard sort.

## Development

```bash
npm run dev            # starlight watch: rebuild and reload the plugin in Steam
npm test               # tests for property, collection and localization logic
npm run typecheck
npm run check-patches  # patches against the current sp.js
```
