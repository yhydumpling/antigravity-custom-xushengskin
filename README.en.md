# Antigravity Custom Splash

> Cross-platform (**Windows & macOS**) pluggable startup splash animation launcher for **Antigravity Desktop** — featuring 1:1 window-matched bounds, diagonal blade-split transitions, VP9 Alpha video overlays, and full compatibility with CDP appearance plugins such as Obsidian Prism.

[简体中文](./README.md) | **English (Current)**

---

## Highlights

- **Native Windows & macOS Support**
  - **Windows**: C# Win32 + DWM window tracker (`native/win-tracker.cs`), per-monitor DPI aware.
  - **macOS**: Swift CoreGraphics + AppKit tracker (`native/mac-tracker.swift`) — reads live window bounds **without requiring Accessibility permission**, hides Dock icon (`LSUIElement`), supports macOS fullscreen Spaces & native corner radius.
- **Non-Invasive & CDP Plugin Friendly**
  - Leaves Antigravity's installation directory and original shortcuts untouched.
  - Preserves `--remote-debugging-port=0` by default so plugins like **Obsidian Prism** attach seamlessly while the splash plays.
- **Pluggable Theme System (`themes/`)**
  - **`ember-blade`** (built-in default): 100% procedural Canvas + Web Audio ember slash & diagonal blade-split reveal. Works out of the box with zero external media.
  - **`sgs-xusheng`**: Complete Three Kingdoms Kill (Jie Xusheng / 界徐盛「破军杀将」) stage template + automated FFmpeg pipeline (`scripts/build-sgs-assets.mjs`) for local user-supplied media.
  - Press **`ESC`** or **double-click** anytime to skip.

---

## Quick Start

### Windows
1. Download `Antigravity-Custom-Splash-win-x64.zip` from [**Releases**](https://github.com/yhydumpling/antigravity-custom-xushengskin/releases) and extract to a permanent folder.
2. Double-click **`安装桌面快捷方式.bat`** to create the desktop shortcut.

### macOS (Apple Silicon & Intel)
1. Download `Antigravity-Custom-Splash-mac-arm64.zip` (Apple Silicon) or `mac-x64.zip` (Intel) from [**Releases**](https://github.com/yhydumpling/antigravity-custom-xushengskin/releases).
2. Drag **`Antigravity Splash.app`** into `/Applications`.
3. Remove the macOS quarantine flag once before first launch:
   ```bash
   xattr -cr "/Applications/Antigravity Splash.app"
   ```

---

## Building From Source

```bash
npm install
npm run build:win   # On Windows
npm run build:mac   # On macOS
```

GitHub Actions (`.github/workflows/release.yml`) automatically builds and smoke-tests both Windows and macOS packages on `workflow_dispatch` or `v*` tag pushes.

---

## Credits & Disclaimer

- Architecture and Windows tracker inspired by [`BlueEmpty/antigravity-splash-launcher`](https://github.com/BlueEmpty/antigravity-splash-launcher).
- Code is licensed under the [MIT License](./LICENSE). Any third-party game media used locally belongs to its respective copyright holders and is intended strictly for personal desktop customization.
