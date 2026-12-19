#!/usr/bin/env bash
set -euo pipefail

UUID="sober-crosshair@mmlo.github.io"
BIN_FILE="$HOME/.local/bin/sober-crosshair"
DESKTOP_FILE="$HOME/.local/share/applications/sober-crosshair.desktop"
CFG_DIR="$HOME/.config/sober-crosshair"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions disable "$UUID" >/dev/null 2>&1 || true
    gnome-extensions uninstall "$UUID" >/dev/null 2>&1 || true
fi

rm -rf "$HOME/.local/share/gnome-shell/extensions/$UUID"
rm -f "$BIN_FILE" "$DESKTOP_FILE"

if command -v gsettings >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    python3 - "$UUID" <<'EOF' || true
import ast
import subprocess
import sys

uuid = sys.argv[1]
for key in ("enabled-extensions", "disabled-extensions"):
    out = subprocess.check_output(["gsettings", "get", "org.gnome.shell", key], text=True).strip()
    if out.startswith("@as "):
        out = out[4:]
    try:
        items = list(ast.literal_eval(out))
    except Exception:
        continue
    if uuid in items:
        items = [x for x in items if x != uuid]
        subprocess.check_call(["gsettings", "set", "org.gnome.shell", key, repr(items)])
EOF
fi

if [ "${1:-}" = "--purge" ]; then
    rm -rf "$CFG_DIR"
    echo "Removed configuration directory $CFG_DIR."
fi

echo "Uninstalled $UUID."
