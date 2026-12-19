import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const LOGICAL_SIZE = 64;
const SCHEMA_ID = 'org.gnome.shell.extensions.sober-crosshair';
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'sober-crosshair']);
const CONFIG_PATH = GLib.build_filenamev([CONFIG_DIR, 'config.json']);

const DEFAULTS = {
    enabled: true,
    only_in_sober: true,
    mode: 'window-center',
    style: 'cross-dot',
    color: '#00ff66',
    outline_color: '#080808',
    size: 'medium',
    windowed_offset_y: 0,
    offset_x: 0,
    offset_y: 0,
};

const COLOR_PRESETS = [
    {label: 'Neon Green', hex: '#00ff66'},
    {label: 'Neon Cyan', hex: '#00f5ff'},
    {label: 'Bright Yellow', hex: '#ffe600'},
    {label: 'Magenta', hex: '#ff2bd6'},
    {label: 'Bright Red', hex: '#ff2e2e'},
    {label: 'Pure White', hex: '#ffffff'},
];

const STYLE_PRESETS = [
    {label: 'Cross + Dot', id: 'cross-dot'},
    {label: 'Open Cross', id: 'cross'},
    {label: 'Sharp Dot', id: 'dot'},
    {label: 'Circle + Dot', id: 'circle-dot'},
];

const SIZE_PRESETS = [
    {label: 'Small', id: 'small', arm: 6, gap: 3, thickness: 1.8, outline: 1.4, dot: 1.6, soloDot: 2.8, ring: 8},
    {label: 'Medium', id: 'medium', arm: 9, gap: 5, thickness: 2.2, outline: 1.6, dot: 2.0, soloDot: 3.5, ring: 11},
    {label: 'Large', id: 'large', arm: 13, gap: 6, thickness: 2.8, outline: 1.8, dot: 2.5, soloDot: 4.5, ring: 14},
];

const WINDOW_OFFSET_Y_PRESETS = [
    {label: '0 px (Fullscreen / Default)', value: 0},
    {label: '+12 px', value: 12},
    {label: '+16 px', value: 16},
    {label: '+20 px', value: 20},
    {label: '-12 px', value: -12},
];

function clampNumber(val, fallback, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeHex(val, fallback) {
    if (typeof val !== 'string')
        return fallback;
    const trimmed = val.trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : fallback;
}

function hexToRgb(hex) {
    const clean = normalizeHex(hex, '#00ff66').slice(1);
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b];
}

function sanitizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const validModes = new Set(['window-center', 'pointer']);
    const validStyles = new Set(STYLE_PRESETS.map(s => s.id));
    const validSizes = new Set(SIZE_PRESETS.map(s => s.id));

    return {
        enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULTS.enabled,
        only_in_sober: typeof src.only_in_sober === 'boolean' ? src.only_in_sober : DEFAULTS.only_in_sober,
        mode: validModes.has(src.mode) ? src.mode : DEFAULTS.mode,
        style: validStyles.has(src.style) ? src.style : DEFAULTS.style,
        color: normalizeHex(src.color, DEFAULTS.color),
        outline_color: normalizeHex(src.outline_color, DEFAULTS.outline_color),
        size: validSizes.has(src.size) ? src.size : DEFAULTS.size,
        windowed_offset_y: clampNumber(src.windowed_offset_y, DEFAULTS.windowed_offset_y, -200, 200),
        offset_x: clampNumber(src.offset_x, DEFAULTS.offset_x, -300, 300),
        offset_y: clampNumber(src.offset_y, DEFAULTS.offset_y, -300, 300),
    };
}

const SoberCrosshairIndicator = GObject.registerClass({
    GTypeName: 'SoberCrosshairIndicator',
}, class SoberCrosshairIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.0, 'Sober Crosshair Overlay');
        this._ext = ext;
        this._syncing = false;

        this._icon = new St.Icon({
            icon_name: 'find-location-symbolic',
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);

        this._buildMenu();
        this._menuOpenSignalId = this.menu.connect('open-state-changed', () => {
            this._ext.refreshVisibilityAndPosition();
        });
    }

    vfunc_event(event) {
        if (event.type() === Clutter.EventType.BUTTON_PRESS &&
            event.get_button() === Clutter.BUTTON_MIDDLE) {
            this._ext.toggleEnabled();
            return Clutter.EVENT_STOP;
        }
        return super.vfunc_event(event);
    }

    _buildMenu() {
        this._enabledSwitch = new PopupMenu.PopupSwitchMenuItem('Crosshair Enabled (Super+Alt+X)', true);
        this._enabledSwitch.connect('toggled', (_item, state) => {
            if (!this._syncing)
                this._ext.updateConfig({enabled: state});
        });
        this.menu.addMenuItem(this._enabledSwitch);

        this._soberOnlySwitch = new PopupMenu.PopupSwitchMenuItem('Only Show in Sober / Roblox', true);
        this._soberOnlySwitch.connect('toggled', (_item, state) => {
            if (!this._syncing)
                this._ext.updateConfig({only_in_sober: state});
        });
        this.menu.addMenuItem(this._soberOnlySwitch);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._modeCenterItem = new PopupMenu.PopupMenuItem('Mode: Window Center (Shift Lock)');
        this._modeCenterItem.connect('activate', () => {
            this._ext.updateConfig({mode: 'window-center'});
        });
        this.menu.addMenuItem(this._modeCenterItem);

        this._modePointerItem = new PopupMenu.PopupMenuItem('Mode: Follow Mouse (Free Aim)');
        this._modePointerItem.connect('activate', () => {
            this._ext.updateConfig({mode: 'pointer'});
        });
        this.menu.addMenuItem(this._modePointerItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._styleSubMenu = new PopupMenu.PopupSubMenuMenuItem('Style');
        this._styleItems = new Map();
        for (const preset of STYLE_PRESETS) {
            const item = new PopupMenu.PopupMenuItem(preset.label);
            item.connect('activate', () => {
                this._ext.updateConfig({style: preset.id});
            });
            this._styleSubMenu.menu.addMenuItem(item);
            this._styleItems.set(preset.id, item);
        }
        this.menu.addMenuItem(this._styleSubMenu);

        this._colorSubMenu = new PopupMenu.PopupSubMenuMenuItem('Color (Super+Alt+C)');
        this._colorItems = new Map();
        for (const preset of COLOR_PRESETS) {
            const item = new PopupMenu.PopupMenuItem(preset.label);
            item.connect('activate', () => {
                this._ext.updateConfig({color: preset.hex});
            });
            this._colorSubMenu.menu.addMenuItem(item);
            this._colorItems.set(preset.hex, item);
        }
        this.menu.addMenuItem(this._colorSubMenu);

        this._sizeSubMenu = new PopupMenu.PopupSubMenuMenuItem('Size');
        this._sizeItems = new Map();
        for (const preset of SIZE_PRESETS) {
            const item = new PopupMenu.PopupMenuItem(preset.label);
            item.connect('activate', () => {
                this._ext.updateConfig({size: preset.id});
            });
            this._sizeSubMenu.menu.addMenuItem(item);
            this._sizeItems.set(preset.id, item);
        }
        this.menu.addMenuItem(this._sizeSubMenu);

        this._offsetSubMenu = new PopupMenu.PopupSubMenuMenuItem('Windowed Y Offset');
        this._offsetItems = new Map();
        for (const preset of WINDOW_OFFSET_Y_PRESETS) {
            const item = new PopupMenu.PopupMenuItem(preset.label);
            item.connect('activate', () => {
                this._ext.updateConfig({windowed_offset_y: preset.value});
            });
            this._offsetSubMenu.menu.addMenuItem(item);
            this._offsetItems.set(preset.value, item);
        }
        this.menu.addMenuItem(this._offsetSubMenu);
    }

    syncFromConfig(cfg) {
        this._syncing = true;
        try {
            this._enabledSwitch.setToggleState(cfg.enabled);
            this._soberOnlySwitch.setToggleState(cfg.only_in_sober);
            this._icon.opacity = cfg.enabled ? 255 : 115;

            this._modeCenterItem.setOrnament(
                cfg.mode === 'window-center' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE
            );
            this._modePointerItem.setOrnament(
                cfg.mode === 'pointer' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE
            );

            for (const [id, item] of this._styleItems)
                item.setOrnament(cfg.style === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

            for (const [hex, item] of this._colorItems)
                item.setOrnament(cfg.color === hex ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

            for (const [id, item] of this._sizeItems)
                item.setOrnament(cfg.size === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

            for (const [val, item] of this._offsetItems)
                item.setOrnament(cfg.windowed_offset_y === val ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        } finally {
            this._syncing = false;
        }
    }

    destroy() {
        if (this._menuOpenSignalId) {
            this.menu.disconnect(this._menuOpenSignalId);
            this._menuOpenSignalId = 0;
        }
        super.destroy();
    }
});

export default class SoberCrosshairExtension extends Extension {
    enable() {
        this._config = {...DEFAULTS};
        this._lastSaveTime = 0;
        this._lastPosX = null;
        this._lastPosY = null;
        this._pointerTimerId = 0;
        this._centerTimerId = 0;
        this._reloadTimerId = 0;
        this._focusSignalId = 0;
        this._trackedWindow = null;
        this._windowSignals = [];
        this._keybindings = [];
        this._fileMonitor = null;
        this._fileMonitorSignalId = 0;

        this._ensureConfigExists();
        this._loadConfigFromDisk();

        this._area = new St.DrawingArea({
            width: LOGICAL_SIZE,
            height: LOGICAL_SIZE,
            reactive: false,
            can_focus: false,
            track_hover: false,
            visible: false,
        });
        this._repaintSignalId = this._area.connect('repaint', area => this._draw(area));
        Main.layoutManager.addTopChrome(this._area, {
            affectsStruts: false,
            trackFullscreen: false,
        });

        this._indicator = new SoberCrosshairIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._indicator.syncFromConfig(this._config);

        this._focusSignalId = global.display.connect('notify::focus-window', () => {
            this._onFocusChanged();
        });

        this._setupFileMonitor();
        this._registerKeybindings();
        this._onFocusChanged();
    }

    _ensureConfigExists() {
        try {
            GLib.mkdir_with_parents(CONFIG_DIR, 0o755);
            if (!GLib.file_test(CONFIG_PATH, GLib.FileTest.EXISTS))
                this._saveConfigToDisk(this._config);
        } catch (e) {
            logError(e, 'sober-crosshair: failed to initialize config directory');
        }
    }

    _loadConfigFromDisk() {
        try {
            const [ok, bytes] = GLib.file_get_contents(CONFIG_PATH);
            if (!ok)
                return false;
            const text = new TextDecoder().decode(bytes);
            const parsed = JSON.parse(text);
            this._config = sanitizeConfig(parsed);
            return true;
        } catch (e) {
            return false;
        }
    }

    _saveConfigToDisk(cfg) {
        try {
            GLib.mkdir_with_parents(CONFIG_DIR, 0o755);
            this._lastSaveTime = GLib.get_monotonic_time();
            GLib.file_set_contents(CONFIG_PATH, `${JSON.stringify(cfg, null, 2)}\n`);
        } catch (e) {
            logError(e, 'sober-crosshair: failed to write config.json');
        }
    }

    _setupFileMonitor() {
        try {
            const file = Gio.File.new_for_path(CONFIG_PATH);
            this._fileMonitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._fileMonitorSignalId = this._fileMonitor.connect('changed', (_mon, _file, _other, eventType) => {
                if (eventType !== Gio.FileMonitorEvent.CHANGED &&
                    eventType !== Gio.FileMonitorEvent.CHANGES_DONE_HINT &&
                    eventType !== Gio.FileMonitorEvent.CREATED)
                    return;

                if (GLib.get_monotonic_time() - this._lastSaveTime < 250000)
                    return;

                if (this._reloadTimerId)
                    GLib.source_remove(this._reloadTimerId);
                this._reloadTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
                    this._reloadTimerId = 0;
                    if (this._loadConfigFromDisk()) {
                        this._indicator?.syncFromConfig(this._config);
                        this._area?.queue_repaint();
                        this.refreshVisibilityAndPosition();
                    }
                    return GLib.SOURCE_REMOVE;
                });
            });
        } catch (e) {
            logError(e, 'sober-crosshair: failed to monitor config.json');
        }
    }

    _loadSettings() {
        try {
            const schemaDir = this.dir.get_child('schemas').get_path();
            const schemaSource = Gio.SettingsSchemaSource.new_from_directory(
                schemaDir,
                Gio.SettingsSchemaSource.get_default(),
                false
            );
            const schemaObj = schemaSource.lookup(SCHEMA_ID, true);
            if (!schemaObj)
                return null;
            return new Gio.Settings({settings_schema: schemaObj});
        } catch (e) {
            logError(e, 'sober-crosshair: failed to load GSettings schema');
            return null;
        }
    }

    _registerKeybindings() {
        this._settings = this._loadSettings();
        if (!this._settings)
            return;

        const bindings = [
            ['toggle-crosshair', () => this.toggleEnabled()],
            ['toggle-mode', () => this.toggleMode()],
            ['cycle-color', () => this.cycleColor()],
        ];

        for (const [name, handler] of bindings) {
            try {
                Main.wm.addKeybinding(
                    name,
                    this._settings,
                    Meta.KeyBindingFlags.NONE,
                    Shell.ActionMode.NORMAL,
                    handler
                );
                this._keybindings.push(name);
            } catch (e) {
                logError(e, `sober-crosshair: failed to bind ${name}`);
            }
        }
    }

    updateConfig(patch) {
        this._config = sanitizeConfig({...this._config, ...patch});
        this._saveConfigToDisk(this._config);
        this._indicator?.syncFromConfig(this._config);
        this._area?.queue_repaint();
        this.refreshVisibilityAndPosition();
    }

    toggleEnabled() {
        this.updateConfig({enabled: !this._config.enabled});
    }

    toggleMode() {
        const nextMode = this._config.mode === 'window-center' ? 'pointer' : 'window-center';
        this.updateConfig({mode: nextMode});
    }

    cycleColor() {
        const idx = COLOR_PRESETS.findIndex(c => c.hex === this._config.color);
        const next = COLOR_PRESETS[(idx + 1) % COLOR_PRESETS.length];
        this.updateConfig({color: next.hex});
    }

    _isSoberWindow(win) {
        if (!win)
            return false;
        const candidates = [
            win.get_wm_class?.(),
            win.get_wm_class_instance?.(),
            win.get_title?.(),
            Shell.WindowTracker.get_default().get_window_app(win)?.get_id?.(),
        ];
        return candidates.some(val => {
            if (!val)
                return false;
            const lower = String(val).toLowerCase();
            return lower.includes('sober') || lower.includes('roblox');
        });
    }

    _detachTrackedWindow() {
        if (this._trackedWindow) {
            for (const id of this._windowSignals)
                this._trackedWindow.disconnect(id);
        }
        this._trackedWindow = null;
        this._windowSignals = [];
    }

    _onFocusChanged() {
        this._detachTrackedWindow();
        const win = global.display.focus_window;
        if (win) {
            this._trackedWindow = win;
            this._windowSignals.push(
                win.connect('position-changed', () => this._updatePosition()),
                win.connect('size-changed', () => this._updatePosition())
            );
        }
        this.refreshVisibilityAndPosition();
    }

    _stopPositionTimers() {
        if (this._pointerTimerId) {
            GLib.source_remove(this._pointerTimerId);
            this._pointerTimerId = 0;
        }
        if (this._centerTimerId) {
            GLib.source_remove(this._centerTimerId);
            this._centerTimerId = 0;
        }
    }

    _shouldShow() {
        if (!this._config.enabled)
            return false;
        if (this._indicator?.menu?.isOpen)
            return true;
        if (!this._config.only_in_sober)
            return true;
        return this._isSoberWindow(global.display.focus_window);
    }

    refreshVisibilityAndPosition() {
        if (!this._area)
            return;

        const show = this._shouldShow();
        this._stopPositionTimers();

        if (!show) {
            this._area.visible = false;
            return;
        }

        this._updatePosition();
        this._area.visible = true;
        Main.uiGroup.set_child_above_sibling(this._area, null);
        this._area.queue_repaint();

        if (this._config.mode === 'pointer') {
            this._pointerTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 8, () => {
                this._updatePosition();
                return GLib.SOURCE_CONTINUE;
            });
        } else {
            this._centerTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                this._updatePosition();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _setActorCenter(cx, cy) {
        if (!this._area)
            return;
        const px = Math.round(cx + this._config.offset_x - LOGICAL_SIZE / 2);
        const py = Math.round(cy + this._config.offset_y - LOGICAL_SIZE / 2);
        if (px !== this._lastPosX || py !== this._lastPosY) {
            this._lastPosX = px;
            this._lastPosY = py;
            this._area.set_position(px, py);
        }
    }

    _updatePosition() {
        if (!this._area)
            return;

        if (this._config.mode === 'pointer') {
            const [x, y] = global.get_pointer();
            this._setActorCenter(x, y);
            return;
        }

        const win = global.display.focus_window;
        if (win && (!this._config.only_in_sober || this._isSoberWindow(win))) {
            const rect = win.get_frame_rect();
            const extraY = win.is_fullscreen?.() ? 0 : this._config.windowed_offset_y;
            this._setActorCenter(rect.x + rect.width / 2, rect.y + rect.height / 2 + extraY);
            return;
        }

        const mon = Main.layoutManager.primaryMonitor ?? Main.layoutManager.focusMonitor;
        if (mon)
            this._setActorCenter(mon.x + mon.width / 2, mon.y + mon.height / 2);
    }

    _draw(area) {
        const [sw, sh] = area.get_surface_size();
        if (sw <= 0 || sh <= 0)
            return;

        const cr = area.get_context();
        try {
            const cx = sw / 2;
            const cy = sh / 2;
            const scale = sw / LOGICAL_SIZE;
            const spec = SIZE_PRESETS.find(s => s.id === this._config.size) ?? SIZE_PRESETS[1];

            const arm = spec.arm * scale;
            const gap = spec.gap * scale;
            const thickness = spec.thickness * scale;
            const outline = spec.outline * scale;
            const dotR = spec.dot * scale;
            const soloDotR = spec.soloDot * scale;
            const ringR = spec.ring * scale;

            const [fgR, fgG, fgB] = hexToRgb(this._config.color);
            const [bgR, bgG, bgB] = hexToRgb(this._config.outline_color);
            const style = this._config.style;

            const drawCrossSegments = (lineWidth, r, g, b) => {
                const segs = [
                    [cx - gap - arm, cy, cx - gap, cy],
                    [cx + gap, cy, cx + gap + arm, cy],
                    [cx, cy - gap - arm, cx, cy - gap],
                    [cx, cy + gap, cx, cy + gap + arm],
                ];
                cr.setLineCap(Cairo.LineCap.SQUARE);
                cr.setLineWidth(lineWidth);
                cr.setSourceRGBA(r, g, b, 1.0);
                for (const [x1, y1, x2, y2] of segs) {
                    cr.moveTo(x1, y1);
                    cr.lineTo(x2, y2);
                }
                cr.stroke();
            };

            const drawDot = (radius, r, g, b) => {
                cr.setSourceRGBA(r, g, b, 1.0);
                cr.arc(cx, cy, radius, 0, 2 * Math.PI);
                cr.fill();
            };

            const drawRing = (radius, lineWidth, r, g, b) => {
                cr.setSourceRGBA(r, g, b, 1.0);
                cr.setLineWidth(lineWidth);
                cr.arc(cx, cy, radius, 0, 2 * Math.PI);
                cr.stroke();
            };

            if (style === 'cross-dot' || style === 'cross') {
                drawCrossSegments(thickness + 2 * outline, bgR, bgG, bgB);
                if (style === 'cross-dot')
                    drawDot(dotR + outline, bgR, bgG, bgB);

                drawCrossSegments(thickness, fgR, fgG, fgB);
                if (style === 'cross-dot')
                    drawDot(dotR, fgR, fgG, fgB);
            } else if (style === 'dot') {
                drawDot(soloDotR + outline, bgR, bgG, bgB);
                drawDot(soloDotR, fgR, fgG, fgB);
            } else if (style === 'circle-dot') {
                drawRing(ringR, thickness + 2 * outline, bgR, bgG, bgB);
                drawDot(dotR + outline, bgR, bgG, bgB);

                drawRing(ringR, thickness, fgR, fgG, fgB);
                drawDot(dotR, fgR, fgG, fgB);
            }
        } finally {
            cr.$dispose();
        }
    }

    disable() {
        this._stopPositionTimers();
        if (this._reloadTimerId) {
            GLib.source_remove(this._reloadTimerId);
            this._reloadTimerId = 0;
        }

        for (const name of this._keybindings)
            Main.wm.removeKeybinding(name);
        this._keybindings = [];
        this._settings = null;

        if (this._fileMonitor) {
            if (this._fileMonitorSignalId)
                this._fileMonitor.disconnect(this._fileMonitorSignalId);
            this._fileMonitor.cancel();
            this._fileMonitor = null;
            this._fileMonitorSignalId = 0;
        }

        if (this._focusSignalId) {
            global.display.disconnect(this._focusSignalId);
            this._focusSignalId = 0;
        }
        this._detachTrackedWindow();

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        if (this._area) {
            if (this._repaintSignalId) {
                this._area.disconnect(this._repaintSignalId);
                this._repaintSignalId = 0;
            }
            Main.layoutManager.removeChrome(this._area);
            this._area.destroy();
            this._area = null;
        }
    }
}
