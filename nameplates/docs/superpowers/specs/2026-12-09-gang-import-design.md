# Gang import for the nameplate generator

Date: 2026-12-09

## Goal

Import a Necromunda gang from Munda Manager and generate a nameplate for each fighter in one go,
from inside the existing nameplate page (https://nameplates.ordoacerbus.com/).

## Approach

A single script, `nameplates/gang-import.js`, loaded through the `head-extra` setting of
web-openscad-editor. It adds a "Gang import" panel to the editor page and renders the plates with
its own copy of the editor's worker. No changes to web-openscad-editor are needed. (A generic
batch feature has been proposed upstream: yawkat/web-openscad-editor#40. This script is the
stop-gap and may be replaced by it.)

The script reads `window.__WOSE_MODEL__` for the worker URL, the model path
(`scadInputPath`), the default parameters and the file name rule (`exportFileStem`). It sends the
worker `{type: "render", input, previewStyle, normalParams, additionalParams}` and receives
`{type: "ok", stl}` or `{type: "error", ...}`. It must wait for `__WOSE_MODEL__` to be defined.

## Importing

- A "Gang import" button opens a panel. The user pastes a gang URL or a bare ID. The script
  extracts the UUID.
- It fetches `https://www.mundamanager.com/api/gangs/{id}/data` from the browser. The API is
  public, sends `Access-Control-Allow-Origin: *`, and is limited to 10 requests a minute.
- Clear messages for 404 (not found or hidden gang), 429 (rate limited) and network errors.

Relevant response fields: `gang.name`; per fighter in `fighters`: `id`, `name`, `type`,
`killed`, `retired`, `enslaved`, `captured`, `is_vehicle`. There is no base size.

## Fighter table

One row per fighter, in the gang's order: tick box, plate text, base size dropdown, fighter type
as a grey label.

- Text starts as the fighter's `name`.
- Fighters that are killed, retired, enslaved or captured, and vehicles, are shown but unticked.
- Base size starts as the sidebar's current `Base_size`.
- Edits to a row's text or base size are saved in the browser's local storage, keyed by fighter
  ID. Re-importing restores them. Rows that have not been edited keep following the sidebar.
- Select-all and clear-all buttons.

## Rendering and download

- "Render selected" renders one row at a time with the current sidebar settings, overridden by
  the row's text and base size. Progress is shown as "n of m". A failed row is marked and
  skipped.
- The result downloads as `<gang name>.zip` with one STL per fighter. File names come from
  `exportFileStem`, made safe for file systems, with a number added to duplicates.
- The zip is written by hand (stored, no compression, CRC-32), without a dependency.

## Build

- `build-site.sh` copies `gang-import.js` into the output.
- `editor.toml` loads it through `head-extra`.
- A short `nameplates/README.md` documents the setup.

## Testing

- Unit tests (Node, no dependencies) for the zip writer, file name handling, gang parsing and the
  remembered choices.
- A browser check with a mocked Munda Manager response, and one real import if the user supplies
  a gang URL.

## Out of scope

3D preview of each plate, a combined single-file export, and Munda Manager data beyond names and
IDs.

## Risks

The script depends on the worker's current message format. Each build pins its own worker, so
only a rebuild can break it.
