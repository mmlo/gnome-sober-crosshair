#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="$ROOT_DIR/extension"
DIST_DIR="$ROOT_DIR/dist"
UUID="sober-crosshair@mmlo.github.io"
ZIP_NAME="${UUID}.shell-extension.zip"
ZIP_PATH="$DIST_DIR/$ZIP_NAME"

echo "[1/5] Validating metadata, JS, and Python CLI..."
python3 - "$EXT_DIR/metadata.json" "$UUID" <<'EOF'
import json, sys
meta = json.load(open(sys.argv[1], encoding="utf-8"))
assert meta["uuid"] == sys.argv[2], f"Unexpected uuid: {meta['uuid']}"
assert "shell-version" in meta and len(meta["shell-version"]) > 0
EOF

if command -v node >/dev/null 2>&1; then
    node --input-type=module --check < "$EXT_DIR/extension.js"
elif command -v gjs >/dev/null 2>&1; then
    echo "node not found; skipping node syntax check (gjs present)."
fi

python3 -m py_compile "$ROOT_DIR/bin/sober-crosshair"

echo "[2/5] Compiling GSettings schemas..."
glib-compile-schemas --strict "$EXT_DIR/schemas"

echo "[3/5] Packaging $ZIP_NAME..."
mkdir -p "$DIST_DIR"
rm -f "$ZIP_PATH" "$DIST_DIR/SHA256SUMS.txt"

(
    cd "$EXT_DIR"
    zip -r "$ZIP_PATH" \
        metadata.json \
        extension.js \
        schemas/org.gnome.shell.extensions.sober-crosshair.gschema.xml \
        schemas/gschemas.compiled
)

echo "[4/5] Verifying zip archive contents..."
python3 - "$ZIP_PATH" <<'EOF'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    names = set(z.namelist())
    required = {
        "metadata.json",
        "extension.js",
        "schemas/org.gnome.shell.extensions.sober-crosshair.gschema.xml",
        "schemas/gschemas.compiled",
    }
    missing = required - names
    assert not missing, f"Missing files in zip: {missing}"
    print("Zip contents:", sorted(names))
EOF

echo "[5/5] Generating SHA256SUMS.txt..."
(
    cd "$DIST_DIR"
    sha256sum "$ZIP_NAME" > SHA256SUMS.txt
    cat SHA256SUMS.txt
)

echo "Build complete: $ZIP_PATH"
