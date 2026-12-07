# Antigravity Custom Splash

> 跨平台（**Windows & macOS**）**Antigravity Desktop 可插拔启动开场动画启动器** —— 支持窗口尺寸 1:1 贴合、斜向刀光裂屏退场、VP9 透明通道叠加与完全自定义主题包（含界徐盛「破军杀将」+「无双 · 万军取首」完整主题模板与一键 FFmpeg 素材构建管线）。

**简体中文（当前）** | [English](./README.en.md)

---

## 核心特性

- **Windows & macOS 原生双端支持**
  - **Windows**：基于 C# / Win32 + DWM 原生追踪器（`native/win-tracker.cs`），DPI 自适应，1:1 贴合冷/热启动窗口。
  - **macOS**：基于 Swift / CoreGraphics + AppKit 原生追踪器（`native/mac-tracker.swift`），**无需辅助功能（Accessibility）权限**即可读取 Antigravity 窗口坐标并置前，自动隐藏 Dock 图标（`LSUIElement`），支持全屏 Space 覆盖与 macOS 圆角。
- **零侵入 & 完美兼容 Obsidian Prism 等 CDP 外观插件**
  - 不修改 Antigravity 安装目录与原版快捷方式；
  - 默认透传 `--remote-debugging-port=0`，动画播放期间后台并行拉起 Antigravity，切入主界面时外观主题已就绪。
- **插件化主题引擎（`themes/`）**
  - 开箱内置 **`ember-blade`**（100% 原生 Canvas + Web Audio 火焰斩击与裂屏退场演示主题，零外部素材依赖）；
  - 内置 **`sgs-xusheng`**（界徐盛「破军杀将」出场 + 特殊跃空重劈 + 透明通道「无双 · 万军取首」叠加 + 裂屏退场完整舞台模板）；
  - 在 `config.json` 中修改 `"theme"` 即可秒切，支持按 `ESC` 或**双击画面**随时跳过。

---

## 快速安装

### Windows 便携版
1. 从 [**Releases**](https://github.com/yhydumpling/antigravity-custom-xushengskin/releases) 下载 `Antigravity-Custom-Splash-win-x64.zip` 并解压到固定目录（如 `C:\Users\<你>\AppData\Local\Programs\Antigravity-Custom-Splash`）。
2. 双击目录内的 **`安装桌面快捷方式.bat`**，在桌面生成 **`Antigravity (启动动画版)`**。
3. 双击快捷方式启动即可。

### macOS 版（Apple Silicon / Intel）
1. 从 [**Releases**](https://github.com/yhydumpling/antigravity-custom-xushengskin/releases) 下载对应架构的 `Antigravity-Custom-Splash-mac-arm64.zip`（M 芯片）或 `mac-x64.zip`（Intel）。
2. 解压后将 **`Antigravity Splash.app`** 拖入 `/Applications`（应用程序）目录。
3. 由于开源项目未购买商业 Apple Developer 签名，首次打开前请在终端执行一次清除隔离属性：
   ```bash
   xattr -cr "/Applications/Antigravity Splash.app"
   ```
4. 之后即可像普通应用一样双击或固定到 Dock 启动 Antigravity。

---

## 启用界徐盛「破军杀将」+「无双 · 万军取首」主题

为遵循第三方版权规范，本公开仓库仅提供主题舞台代码与自动化构建脚本，不包含游戏原版音视频。准备好你本地的 3 份素材后，安装 `ffmpeg` 并执行一条命令即可自动完成剪辑、120fps 慢动作落焰延展、绿幕去水印抠像和语音踩点对齐：

```bash
node scripts/build-sgs-assets.mjs \
  --xusheng  "<界徐盛-破军杀将动皮视频.mp4>" \
  --wushuang "<无双万军取首绿幕视频.mp4>" \
  --voice    "<破军杀将语音视频或音频.mp4>"
```

然后将 `config.json` 中的 `"theme"` 改为 `"sgs-xusheng"`：

```json
{
  "theme": "sgs-xusheng",
  "targetExe": "",
  "targetArgs": ["--remote-debugging-port=0"],
  "targetProcess": "Antigravity",
  "windowStatePath": "",
  "userName": "Starfarer",
  "introVolume": 0.55
}
```

> 便携版/macOS `.app` 用户的主题素材放在 `resources/app/themes/sgs-xusheng/assets/` 目录；macOS 打包版的 `config.json` 位于 `~/Library/Application Support/AntigravityCustomSplash/config.json`。

---

## 从源码运行与构建

环境要求：**Node.js 20+**（Windows 需自带 `.NET 4.x csc.exe`；macOS 需 Xcode Command Line Tools `swiftc`）。

```bash
# 1. 安装依赖
npm install

# 2. 编译当前平台的原生追踪器并打包
npm run build:win   # Windows
npm run build:mac   # macOS

# 3. 开发模式直接运行
npm start
```

### 创建你自己的主题
在 `themes/<your-theme>/` 下放置 `theme.json` + `overlay.html` + `overlay.css` + `overlay.js` 即可：
- 通过 `window.launcherAPI.getInitialState()` 获取配置、平台名（`win32` / `darwin`）与窗口最大化状态；
- 结束前调用 `window.launcherAPI.requestReveal()` 激活底层 Antigravity 窗口，退场动画结束后调用 `window.launcherAPI.notifyFinished()` 退出启动器。

---

## 致谢与版权声明

- 本项目架构灵感与 Windows 窗口追踪基础参考自上游开源项目 [`BlueEmpty/antigravity-splash-launcher`](https://github.com/BlueEmpty/antigravity-splash-launcher)。
- 本项目源代码采用 [MIT License](./LICENSE) 开源；任何第三方游戏画面、音频与字体素材版权均归原权利方所有，请仅作个人桌面美化与学习交流用途，严禁用于商业用途。
