# Nameplates

An OpenSCAD model for base nameplates (`nameplate.scad`), published as a web generator at
https://nameplates.ordoacerbus.com/ using
[web-openscad-editor](https://github.com/yawkat/web-openscad-editor).

## Building and publishing the site

```bash
./build-site.sh                    # build into ./out
./build-site.sh --deploy           # build, then upload with rsync
./build-site.sh --deploy --prune   # also delete old files from the server
```

See the comments at the top of `build-site.sh` for the options.

## Gang import

The page has a **Gang import** button next to **Profiles**. Paste the link to a gang on
[Munda Manager](https://www.mundamanager.com/) and press Import. Each fighter gets a row with:

- a tick box (fighters who are killed, retired, enslaved or captured, and vehicles, start unticked),
- the plate text, which starts as the fighter's name,
- a base size, which starts as "same as sidebar".

Font, arc and the other settings come from the sidebar. **Render selected** renders the plates one
at a time and downloads a zip of STL files. Changes to a fighter's text or base size are
remembered in the browser, so importing the gang again keeps them.

The gang must be visible without logging in. Munda Manager allows 10 requests a minute, and an
import uses one.

### How it works

`gang-import.js` is loaded by the page through `head-extra` in `editor.toml`, and `build-site.sh`
copies it into the output. It uses the page's `window.__WOSE_MODEL__` settings, reads the sidebar
values from the page address, and starts its own copy of the editor's worker to render each plate.
It therefore depends on the worker's message format, but each build contains its own worker, so
only a rebuild can break it.

A generic batch feature has been proposed for web-openscad-editor
([#40](https://github.com/yawkat/web-openscad-editor/issues/40)); this script may be replaced by it.

### Tests

```bash
node --test tests/gang-import.test.mjs
```

The tests need Node and Python 3. They cover the parts that do not need a browser: reading the
gang data, file names, remembered choices, the zip writer, sidebar settings and the render loop.
