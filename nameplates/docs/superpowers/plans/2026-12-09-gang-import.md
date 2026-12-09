# Gang Import Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Gang import" panel to the nameplate page that imports a Munda Manager gang and downloads a zip of nameplate STLs.

**Architecture:** One ES module, `nameplates/gang-import.js`, loaded through `head-extra`. Pure logic (parsing, file names, zip, remembered choices, render loop) is exported and tested under Node; the DOM and worker code runs only in a browser. Spec: `docs/superpowers/specs/2026-12-09-gang-import-design.md`.

**Tech Stack:** Plain ES modules, Node's built-in test runner (`node --test`), Bootstrap 5 (already on the page), Python 3 `zipfile` for checking the zip in tests.

---

## File structure

- Create `nameplates/gang-import.js`: pure functions, then browser UI guarded by `typeof document !== "undefined"`.
- Create `nameplates/tests/gang-import.test.mjs`: Node tests for the pure functions.
- Modify `nameplates/build-site.sh`: copy `gang-import.js` into the output.
- Modify `nameplates/editor.toml`: load the script through `head-extra`.
- Create `nameplates/README.md`: setup and usage.

## Chunk 1: Pure logic

### Task 1: Gang ID and gang data parsing

**Files:** Create `gang-import.js`, `tests/gang-import.test.mjs`

- [ ] Test `parseGangId`: accepts a full gang URL, a bare UUID, a UUID with surrounding spaces; returns `null` for empty or non-UUID text.
- [ ] Test `parseGang`: from the API shape (`{gang:{name}, fighters:[{id,name,type,killed,retired,enslaved,captured,is_vehicle}]}`) returns `{name, fighters:[{id,name,type,include}]}`; `include` is false for killed, retired, enslaved, captured or vehicle fighters; blank names fall back to the type.
- [ ] Run `node --test tests/` and see both fail; implement; see them pass; commit.

### Task 2: File names

- [ ] Test `safeFileName`: replaces `/ \ : * ? " < > |` and control characters with `_`, collapses spaces, trims, limits to 100 characters, falls back to `nameplate` when empty ("Violet/Violent" becomes "Violet_Violent").
- [ ] Test `uniqueNames`: `["a","a","b"]` becomes `["a","a (2)","b"]`, case-insensitively.
- [ ] Test `exportStem(exportFileStem, params, fallback)`: evaluates `{js}` with parameters as variables, uses `{fixed}` if there is no `js`, and falls back if evaluation throws.
- [ ] Implement; commit.

### Task 3: Remembered choices

- [ ] Test `loadChoices`/`saveChoice` with an in-memory storage object: edits are stored per fighter ID, an empty choice removes the entry, corrupt JSON gives `{}`.
- [ ] Test `applyChoices(fighters, choices)`: sets `text`/`base` and the edited flags, leaves other rows following the sidebar (`base: ""`).
- [ ] Implement; commit.

### Task 4: Zip writer

- [ ] Test `buildZip`: output opened by Python's `zipfile` (`testzip()` returns `None`), names and contents round-trip, including a UTF-8 name.
- [ ] Implement stored (uncompressed) zip with CRC-32, UTF-8 flag, local headers, central directory and end record; commit.

### Task 5: Sidebar settings and render loop

- [ ] Test `readSidebarParams(defaults, hash)`: decodes the page's hash (URL-encoded base64 of the changed parameters as JSON) over the defaults; bad hash gives the defaults.
- [ ] Test `renderAll(rows, {renderOne, onProgress})` with a fake `renderOne`: renders in order, reports progress `(done, total)`, records failures per row without stopping, resolves `{files, failures}`.
- [ ] Implement; commit.

## Chunk 2: Browser UI and build

### Task 6: Worker wrapper and panel

- [ ] `createRenderer(model)`: one `Worker` from `model.workerUrl`; `renderOne(params)` posts `{type:"render", input: model.scadInputPath, previewStyle, normalParams: params, additionalParams: {}}`, ignores `progress` messages, resolves the `stl` bytes on `ok`, rejects with the message on `error`; `close()` terminates it.
- [ ] Panel: button added beside the Profiles button, Bootstrap modal with URL field, Import button, status line, fighter table (tick, text, base size select with "Same as sidebar" plus the page's own options, type label), select-all/clear-all, Render button with progress, zip download via `<a download>`.
- [ ] Wire everything; no automated test (needs a browser).

### Task 7: Build and config

- [ ] `build-site.sh` copies `gang-import.js` to `$out` after generation.
- [ ] `editor.toml`: `head-extra = '<script type="module" src="./gang-import.js"></script>'`.
- [ ] `README.md` for the folder.

### Task 8: Browser check

- [ ] Serve the built site locally, import the real test gang, render all, download the zip, check STL files and names.
- [ ] Check failure handling and remembered choices after a reload.
- [ ] Commit, push, open a pull request.
