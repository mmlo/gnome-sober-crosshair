#!/usr/bin/env bash
set -euo pipefail

REPO="mmlo/gnome-sober-crosshair"
UUID="sober-crosshair@mmlo.github.io"
ZIP_NAME="${UUID}.shell-extension.zip"
RAW_BASE="https://raw.githubusercontent.com/${REPO}/main"
RELEASE_BASE="https://github.com/${REPO}/releases/latest/download"

BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
CFG_DIR="$HOME/.config/sober-crosshair"
CFG_FILE="$CFG_DIR/config.json"

SCRIPT_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

LOCAL_MODE=false
if [ "${1:-}" = "--local" ]; then
    LOCAL_MODE=true
elif [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/dist/$ZIP_NAME" ] && [ -f "$SCRIPT_DIR/bin/sober-crosshair" ]; then
    LOCAL_MODE=true
fi

for cmd in gnome-extensions python3; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Error: required command '$cmd' not found." >&2
        exit 1
    fi
done

if [ "$LOCAL_MODE" = false ]; then
    for cmd in curl sha256sum; do
        if ! command -v "$cmd" >/dev/null 2>&1; then
            echo "Error: required command '$cmd' not found." >&2
            exit 1
        fi
    done
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if [ "$LOCAL_MODE" = true ]; then
    echo "Installing from local build in $SCRIPT_DIR..."
    ZIP_PATH="$SCRIPT_DIR/dist/$ZIP_NAME"
    CLI_SRC="$SCRIPT_DIR/bin/sober-crosshair"
    DESKTOP_SRC="$SCRIPT_DIR/desktop/sober-crosshair.desktop"
    if [ -f "$SCRIPT_DIR/dist/SHA256SUMS.txt" ]; then
        (cd "$SCRIPT_DIR/dist" && sha256sum -c SHA256SUMS.txt)
    fi
else
    echo "Downloading latest release from GitHub ($REPO)..."
    curl -fsSL "$RELEASE_BASE/$ZIP_NAME" -o "$TMP_DIR/$ZIP_NAME"
    curl -fsSL "$RELEASE_BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt"
    (cd "$TMP_DIR" && sha256sum -c SHA256SUMS.txt)
    ZIP_PATH="$TMP_DIR/$ZIP_NAME"

    curl -fsSL "$RAW_BASE/bin/sober-crosshair" -o "$TMP_DIR/sober-crosshair"
    curl -fsSL "$RAW_BASE/desktop/sober-crosshair.desktop" -o "$TMP_DIR/sober-crosshair.desktop"
    CLI_SRC="$TMP_DIR/sober-crosshair"
    DESKTOP_SRC="$TMP_DIR/sober-crosshair.desktop"
fi

echo "Installing GNOME Shell extension ($UUID)..."
gnome-extensions install --force "$ZIP_PATH"

echo "Installing CLI helper and desktop launcher..."
mkdir -p "$BIN_DIR" "$APP_DIR" "$CFG_DIR"
install -m 0755 "$CLI_SRC" "$BIN_DIR/sober-crosshair"
sed "s|^Exec=.*|Exec=$BIN_DIR/sober-crosshair --toggle|" "$DESKTOP_SRC" > "$APP_DIR/sober-crosshair.desktop"
chmod 0644 "$APP_DIR/sober-crosshair.desktop"

if [ ! -f "$CFG_FILE" ]; then
    cat > "$CFG_FILE" <<'EOF'
{
  "enabled": true,
  "only_in_sober": true,
  "mode": "window-center",
  "style": "cross-dot",
  "color": "#00ff66",
  "outline_color": "#080808",
  "size": "medium",
  "windowed_offset_y": 0,
  "offset_x": 0,
  "offset_y": 0
}
EOF
fi

echo "Enabling extension..."
if gnome-extensions enable "$UUID" >/dev/null 2>&1; then
    echo "Extension enabled!"
    gnome-extensions info "$UUID" || true
else
    echo "Pre-enabling extension in GSettings for next GNOME Shell session..."
    python3 - "$UUID" <<'EOF'
import ast
import subprocess
import sys

uuid = sys.argv[1]

def get_list(key):
    out = subprocess.check_output(
        ["gsettings", "get", "org.gnome.shell", key],
        text=True,
    ).strip()
    if out.startswith("@as "):
        out = out[4:]
    try:
        val = ast.literal_eval(out)
        return list(val) if isinstance(val, (list, tuple)) else []
    except Exception:
        return []

def set_list(key, items):
    subprocess.check_call(
        ["gsettings", "set", "org.gnome.shell", key, repr(items)],
    )

enabled = get_list("enabled-extensions")
if uuid not in enabled:
    enabled.append(uuid)
    set_list("enabled-extensions", enabled)

disabled = get_list("disabled-extensions")
if uuid in disabled:
    disabled = [x for x in disabled if x != uuid]
    set_list("disabled-extensions", disabled)
EOF
    echo ""
    echo "NOTE: Because GNOME Shell on Wayland only scans newly installed extensions on login,"
    echo "please log out and log back in once. The extension is already pre-enabled and will"
    echo "appear in your top bar automatically after logging back in."
fi

echo ""
echo "Installation complete!"
echo "  Config:   $CFG_FILE"
echo "  CLI:      $BIN_DIR/sober-crosshair --status"
echo "  Launcher: $APP_DIR/sober-crosshair.desktop"
