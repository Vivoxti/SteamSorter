# Steam Sorter

A [Millennium](https://steambrew.app) plugin that adds your own numeric sort properties to the Steam library, such as "Rating" or "Rank", and lets you order any collection by hand.

<p align="center">
  <img src="docs/images/settings-properties.png" alt="Plugin settings: list of properties" width="320">
  &nbsp;
  <img src="docs/images/settings-collections.png" alt="Plugin settings: collections, new property, visibility toggles" width="305">
</p>

## Features

- Create as many properties as you like, right inside Steam. Each game gets a whole number from 0, or no value.
- Properties appear in the library's standard **"Sort by"** menu. Games without a value go last; ties are sorted alphabetically.
- If a number is already taken, choose **Shift the rest (+1)** to keep values unique, or **Keep duplicates**.
- Set values from a game's right-click menu (**"Sorting"**, works for several games at once), the **⇅** button on the game page, or the **"List"** editor in the plugin settings, which supports search, ▲▼ reordering, **"Remove gaps"** and sort direction.
- Available in 13 languages, following Steam's language.

## Custom collection sorting

<p align="center">
  <img src="docs/images/custom-sorting-dialog.png" alt="Custom sorting dialog for a collection" width="560">
</p>

Right-click a collection → **"Custom sorting"** and pick a property. The collection's games are numbered 1, 2, 3…; new games go to the end, removed ones free their place.

<p align="center">
  <img src="docs/images/sort-button.png" alt="Sort button above the left game list" width="260">
</p>

The sort button above the left game list turns this order on in the list. While it is on, you can drag games to reorder them, or drop games from other collections to add them at that spot. Right-click the button for settings.

## Installation

Requires **Millennium ≥ 3.6** and **Node.js ≥ 18**.

1. Install [Millennium](https://github.com/SteamClientHomebrew/Installer/releases/latest/download/MillenniumInstaller-Windows.exe).
2. Build the plugin. It is placed into `Steam\millennium\plugins\` automatically:
   ```bash
   npm install
   npm run build
   ```
3. In **Steam → Millennium → Plugins**, enable **Steam Sorter** and reload the UI.

Data is stored in `%APPDATA%\SteamSorter\data.json` (with a `.bak` backup) and survives reinstalls.

## After a Steam update

The plugin patches Steam's `sp.js` (see [backend/patches.json](backend/patches.json)). If a feature disappears after a Steam update, check which patch no longer matches:

```bash
npm run check-patches
```

Keep the patch list under 3000 bytes: Millennium 3.6 passes it through a ~4 KB pipe, and a larger list hangs Steam on start.

## Development

```bash
npm run dev            # rebuild and reload the plugin in Steam on change
npm test
npm run typecheck
npm run check-patches
```
