#!/usr/bin/env bash
# Build the nameplate generator website into ./out using web-openscad-editor.
#
# Usage: ./build-site.sh [--deploy [--prune]]
#
#   --deploy  After building, upload the site to the web host with rsync. Files already on the
#             host that are not part of the build (such as the favicons) are left alone.
#   --prune   With --deploy, also delete files on the host that are not in the new build, except
#             the favicons. This clears out old worker files, but any browser tab still open on
#             the old version will fail to load its worker until it is refreshed.
#
# Environment variables (all optional):
#   WOSE_DIR   Where web-openscad-editor is checked out. It is cloned there if missing.
#              Default: ~/github/yawkat/web-openscad-editor
#   OUT        Output directory. Default: ./out (next to this script)
#   NO_UPDATE  Set to 1 to skip updating web-openscad-editor to its latest main.
#   DEPLOY_TARGET  rsync destination for --deploy.
#              Default: nameplates:nameplates.ordoacerbus.com/public/
#
# Requirements: git, uv, and network access (the generator downloads OpenSCAD on first run).
# The model includes BOSL2 and text_on_OpenSCAD through the symlinks in this folder, so those
# must point at working copies of the libraries.

set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
wose_dir="${WOSE_DIR:-$HOME/github/yawkat/web-openscad-editor}"
out="${OUT:-$here/out}"
target="${DEPLOY_TARGET:-nameplates:nameplates.ordoacerbus.com/public/}"

deploy=0
prune=0
for arg in "$@"; do
  case "$arg" in
    --deploy) deploy=1 ;;
    --prune) prune=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done
if [ "$prune" = 1 ] && [ "$deploy" = 0 ]; then
  echo "--prune only makes sense with --deploy." >&2
  exit 1
fi

for lib in BOSL2 text_on_OpenSCAD; do
  if [ ! -e "$here/$lib" ]; then
    echo "Missing library '$lib' in $here (a symlink to the OpenSCAD library is expected)." >&2
    exit 1
  fi
done

if [ ! -d "$wose_dir/.git" ]; then
  git clone https://github.com/yawkat/web-openscad-editor.git "$wose_dir"
elif [ "${NO_UPDATE:-0}" != "1" ]; then
  git -C "$wose_dir" pull --ff-only
fi

cd "$wose_dir"
uv sync --frozen

# Start from a clean output directory so old hashed files don't pile up.
rm -rf "$out"
uv run python src/generate.py --config "$here/editor.toml" --output "$out"

# The panel needs the editor's scripting API; without it the page would build but have no button.
if ! compgen -G "$out/static.*/editor/scriptingApi.js" >/dev/null; then
  echo "This web-openscad-editor has no scripting API (see README.md), so gang import would not work." >&2
  exit 1
fi

# The gang import panel is a separate script that the page loads (see editor.toml).
cp "$here/gang-import.js" "$out/gang-import.js"

echo
echo "Built $out"

if [ "$deploy" = 1 ]; then
  rsync_args=(-rv --checksum)
  if [ "$prune" = 1 ]; then
    rsync_args+=(--delete --exclude 'favicon.*')
  fi
  echo "Uploading to $target"
  rsync "${rsync_args[@]}" "$out/" "$target"
else
  echo "Run again with --deploy to upload it to $target"
fi
