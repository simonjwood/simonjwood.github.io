#!/bin/sh
# Copy the rings visualisations from their development repo into the
# unlisted /lectureaids/rings/ folder of this site.
set -eu
src="${1:-$HOME/git/rings_visualisations}"
dest="$(dirname "$0")/../lectureaids/rings"
rm -rf "$dest"
mkdir -p "$dest"
cp "$src"/*.html "$dest"/
cp -r "$src"/assets "$dest"/
echo "Copied $src -> $dest"
