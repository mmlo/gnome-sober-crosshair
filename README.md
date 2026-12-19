# Sober Crosshair Overlay (GNOME Wayland)

A click-through, HiDPI-aware vector crosshair overlay rendered directly inside **GNOME Shell** for **Roblox on Sober** (e.g., *Murder Mystery 2*, *Pilot Training Flight Simulator*, and any game using custom `rbxassetid://` cursors).

## Why does this exist?

Roblox's Android/Console client (which Sober runs on Linux) currently has an upstream UI Texture Streaming bug where custom cloud-fetched cursors (`GunCursor.png`, `GunWaitCursor.png`, `mouse.Icon` `rbxassetid://` assets, and `ClickDetector` icons) stay stuck on the lowest mipmap level in `Pass2d/SoftwareCursor` / `TextureManager2::setResidency`. When bilinearly upscaled, crosshairs turn into blurry squares or faint blobs, and old texture-quality FFlags (`DFFlagTextureQualityOverrideEnabled` / `DFIntTextureQualityOverride`) and `asset_overlay` files do not override cloud `rbxassetid://` cursors.

On **GNOME Wayland**, standard Linux external crosshair apps cannot float above fullscreen games because GNOME Shell does not implement `wlr-layer-shell`. Rendering the reticle directly inside GNOME Shell solves this cleanly.

## Features

- **Crisp at any DPI / scaling:** Uses Cairo + `area.get_surface_size()` for native sharpness on 1x, 1.25x, 1.5x, and 2x fractional scaling.
- **Fullscreen (`F11`) compatible:** Stays above fullscreen Sober windows (`trackFullscreen: false`).
- **Auto-focus detection:** Appears only when a Sober / Roblox window is focused (configurable).
- **Two aiming modes:**
  - **Window Center (Shift Lock):** Locks the reticle to the center of the Sober window (with optional `Windowed Y Offset` if you play maximized instead of `F11`).
  - **Follow Mouse (Free Aim):** Tracks the pointer smoothly for games where you aim with the free cursor.
- **Top-bar panel menu & shortcuts:**
  - `Super + Alt + X`: Toggle crosshair on/off (or middle-click the top-bar icon)
  - `Super + Alt + M`: Switch between **Window Center** and **Follow Mouse**
  - `Super + Alt + C`: Cycle colors (`Neon Green`, `Neon Cyan`, `Bright Yellow`, `Magenta`, `Bright Red`, `Pure White`)
- **4 styles & 3 sizes:** `Cross + Dot`, `Open Cross`, `Sharp Dot`, `Circle + Dot` (`Small`, `Medium`, `Large`).
- **100% external visual overlay:** Never touches Sober/Roblox files, memory, or network traffic (zero Error 318 or account risk).

## Supported Environments

- **Desktop:** GNOME Shell **45 – 51** on Wayland (tested on Fedora 45 / GNOME 51.2, 2160×1440 @ 1.5x HiDPI).
- **Note for non-GNOME desktops:** If you use KDE Plasma, Hyprland, or Sway, consider a `wlr-layer-shell` crosshair overlay or `gamescope`.

---

## Quick Install

Run the installer (downloads the [latest GitHub Release](https://github.com/mmlo/gnome-sober-crosshair/releases/latest), verifies `SHA256SUMS.txt`, installs the extension, CLI, and launcher):

```bash
curl -fsSL https://raw.githubusercontent.com/mmlo/gnome-sober-crosshair/main/install.sh | bash
```

> **First-time Wayland note:** GNOME Shell on Wayland only discovers newly installed extension directories when a session starts. If `gnome-extensions enable` cannot activate it immediately, the installer pre-enables `sober-crosshair@mmlo.github.io` in GSettings—just **log out and log back in once**, and the target icon will appear in your top bar automatically.

## Manual Install (from Releases)

1. Download `sober-crosshair@mmlo.github.io.shell-extension.zip` from [Releases](https://github.com/mmlo/gnome-sober-crosshair/releases/latest).
2. Install it:
   ```bash
   gnome-extensions install --force sober-crosshair@mmlo.github.io.shell-extension.zip
   ```
3. Log out and log back in (Wayland), then enable it:
   ```bash
   gnome-extensions enable sober-crosshair@mmlo.github.io
   ```

---

## Tips for Murder Mystery 2 (MM2)

- **Best experience:** Press `F11` in Sober to enter fullscreen and use **Mode: Window Center (Shift Lock)** with Shift Lock enabled (`Shift`), or switch to **Mode: Follow Mouse (Free Aim)** (`Super+Alt+M`) if you shoot without Shift Lock.
- **Playing windowed / maximized?** If the window titlebar shifts the game's true aim center slightly downward, open the top-bar menu → **Windowed Y Offset** and try `+12 px` or `+16 px` (it automatically resets to `0 px` in fullscreen).

## CLI Control

```bash
sober-crosshair --status
sober-crosshair --toggle
sober-crosshair --mode pointer
sober-crosshair --style circle-dot --color yellow --size large
sober-crosshair --windowed-offset-y 16
```

Live settings are stored in `~/.config/sober-crosshair/config.json` and hot-reload automatically.

## Build from Source

```bash
git clone https://github.com/mmlo/gnome-sober-crosshair.git
cd gnome-sober-crosshair
./scripts/build.sh
./install.sh --local
```

## Uninstall

```bash
curl -fsSL https://raw.githubusercontent.com/mmlo/gnome-sober-crosshair/main/uninstall.sh | bash
```

Pass `--purge` (or `bash -s -- --purge`) to also remove `~/.config/sober-crosshair`.

## License

[GPL-3.0](LICENSE)
