const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const platform = require('./platform');

const ROOT_DIR = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(ROOT_DIR, 'themes');
const TRACKER_BIN = platform.getTrackerPath(ROOT_DIR);

const DEFAULT_THEME = 'ember-blade';

const DEFAULT_CONFIG = {
  theme: DEFAULT_THEME,
  targetExe: platform.getDefaultTargetExe(),
  targetArgs: ['--remote-debugging-port=0'],
  targetProcess: 'Antigravity',
  windowStatePath: platform.getDefaultWindowStatePath(),
  userName: 'Starfarer',
  introVolume: 0.55
};

const isSmokeTest = process.argv.includes('--smoke-test');

if (process.platform === 'darwin' && app.dock && typeof app.dock.hide === 'function') {
  app.dock.hide();
}

if (!isSmokeTest) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

let config = { ...DEFAULT_CONFIG };
let activeTheme = null;
let splashWin = null;
let trackerProc = null;
let spawnTimer = null;
let targetSpawned = false;
let initialIsMaximized = false;

let trackerState = {
  found: false,
  processAlive: false,
  minimized: false,
  maximized: false,
  x: 0,
  y: 0,
  w: 0,
  h: 0
};

function resolveConfigPath() {
  const portablePath = path.join(path.dirname(process.execPath), 'config.json');
  if (fs.existsSync(portablePath)) return portablePath;

  const rootPath = path.join(ROOT_DIR, 'config.json');
  if (fs.existsSync(rootPath)) return rootPath;

  // Packaged macOS .app under /Applications may not be writable; use userData if needed.
  if (process.platform === 'darwin' && ROOT_DIR.includes('.app/Contents/')) {
    const userDir = path.join(os.homedir(), 'Library', 'Application Support', 'AntigravityCustomSplash');
    fs.mkdirSync(userDir, { recursive: true });
    return path.join(userDir, 'config.json');
  }
  return rootPath;
}

const CONFIG_PATH = resolveConfigPath();

function clamp(val, min, max, fallback) {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function expandEnvVars(str) {
  if (typeof str !== 'string') return '';
  let out = str.replace(/%([^%]+)%/g, (_, key) => process.env[key] || `%${key}%`);
  if (out.startsWith('~/') || out === '~') {
    out = path.join(os.homedir(), out.slice(1));
  }
  return out;
}

function readJsonSafe(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function saveConfigPatch(patch) {
  try {
    let current = {};
    if (fs.existsSync(CONFIG_PATH)) {
      current = readJsonSafe(CONFIG_PATH);
    }
    const merged = { ...DEFAULT_CONFIG, ...current, ...patch };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  } catch (err) {
    console.warn('[main] Failed to persist config.json:', err.message);
  }
}

function loadThemeManifest(themeId) {
  const safeId = String(themeId || DEFAULT_THEME).replace(/[^a-zA-Z0-9_-]/g, '');
  const dir = path.join(THEMES_DIR, safeId);
  const manifestPath = path.join(dir, 'theme.json');
  if (!fs.existsSync(manifestPath)) return null;

  try {
    const manifest = readJsonSafe(manifestPath);
    const entry = path.join(dir, manifest.entry || 'overlay.html');
    if (!fs.existsSync(entry)) return null;

    const requiredAssets = Array.isArray(manifest.requiredAssets) ? manifest.requiredAssets : [];
    const missingAssets = requiredAssets.filter((rel) => !fs.existsSync(path.join(dir, rel)));
    return {
      id: safeId,
      dir,
      entry,
      manifest,
      missingAssets
    };
  } catch (err) {
    console.warn(`[main] Invalid theme manifest for "${safeId}":`, err.message);
    return null;
  }
}

function resolveActiveTheme() {
  const requested = loadThemeManifest(config.theme);
  if (requested && requested.missingAssets.length === 0) {
    return requested;
  }
  if (requested && requested.missingAssets.length > 0) {
    console.warn(
      `[main] Theme "${requested.id}" is missing assets (${requested.missingAssets.join(', ')}); falling back to "${DEFAULT_THEME}".`
    );
  }
  const fallback = loadThemeManifest(DEFAULT_THEME);
  if (!fallback) {
    throw new Error(`Fallback theme "${DEFAULT_THEME}" not found in ${THEMES_DIR}`);
  }
  return fallback;
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = readJsonSafe(CONFIG_PATH);
      config = { ...DEFAULT_CONFIG, ...parsed };
    } else {
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n', 'utf8');
    }
  } catch (err) {
    console.error('[main] Failed to load config.json, using defaults:', err.message);
    config = { ...DEFAULT_CONFIG };
  }

  config.theme = typeof config.theme === 'string' && config.theme.trim() ? config.theme.trim() : DEFAULT_THEME;
  config.targetExe = expandEnvVars(config.targetExe || '').trim() || DEFAULT_CONFIG.targetExe;
  if (!fs.existsSync(config.targetExe)) {
    const detected = platform.autoDetectTargetExe();
    if (detected) {
      config.targetExe = detected;
      saveConfigPatch({ targetExe: detected });
    }
  }
  config.windowStatePath = expandEnvVars(config.windowStatePath || '').trim() || DEFAULT_CONFIG.windowStatePath;
  config.introVolume = clamp(Number(config.introVolume), 0, 1, DEFAULT_CONFIG.introVolume);
  config.userName =
    typeof config.userName === 'string' && config.userName.trim()
      ? config.userName.trim().slice(0, 32)
      : 'Starfarer';
  config.targetArgs = Array.isArray(config.targetArgs)
    ? config.targetArgs.filter((arg) => typeof arg === 'string' && arg.length > 0)
    : [...DEFAULT_CONFIG.targetArgs];

  activeTheme = resolveActiveTheme();
}

function rectsIntersect(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function expandWindowedBounds(rect) {
  const pad = process.platform === 'win32' ? 2 : 0;
  return {
    x: rect.x - pad,
    y: rect.y - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2
  };
}

function hasExistingTargetWindow() {
  return Boolean(trackerState.found || trackerState.minimized);
}

function resolveInitialWindowGeometry() {
  // 1) Warm start: query live Antigravity window via native tracker
  if (fs.existsSync(TRACKER_BIN)) {
    try {
      const raw = execFileSync(TRACKER_BIN, ['--find', config.targetProcess || 'Antigravity'], {
        encoding: 'utf8',
        windowsHide: true
      }).trim();
      if (raw) {
        const foundState = JSON.parse(raw);
        if (foundState.found && !foundState.minimized && foundState.w >= 350 && foundState.h >= 250) {
          const dipRect = platform.toDipRect({
            x: foundState.x,
            y: foundState.y,
            width: foundState.w,
            height: foundState.h
          });
          const isMaximized = Boolean(foundState.maximized);
          return { bounds: isMaximized ? dipRect : expandWindowedBounds(dipRect), isMaximized };
        }
      }
    } catch (err) {
      console.warn('[main] Live window lookup skipped:', err.message);
    }
  }

  // 2) Cold start: read Antigravity's saved window_state.json
  try {
    if (config.windowStatePath && fs.existsSync(config.windowStatePath)) {
      const saved = JSON.parse(fs.readFileSync(config.windowStatePath, 'utf8'));
      const savedRect = {
        x: Math.round(Number(saved.x)),
        y: Math.round(Number(saved.y)),
        width: Math.round(Number(saved.width)),
        height: Math.round(Number(saved.height))
      };
      const valid =
        Number.isFinite(savedRect.x) &&
        Number.isFinite(savedRect.y) &&
        Number.isFinite(savedRect.width) &&
        Number.isFinite(savedRect.height) &&
        savedRect.width >= 350 &&
        savedRect.height >= 250;

      if (valid) {
        const display = screen.getDisplayMatching(savedRect);
        if (saved.isMaximized) {
          return { bounds: { ...display.workArea }, isMaximized: true };
        }
        if (saved.isFullScreen) {
          return { bounds: { ...display.bounds }, isMaximized: true };
        }
        if (screen.getAllDisplays().some((d) => rectsIntersect(savedRect, d.workArea))) {
          return { bounds: expandWindowedBounds(savedRect), isMaximized: false };
        }
      }
    }
  } catch (err) {
    console.warn('[main] Failed to parse window_state.json:', err.message);
  }

  // 3) Fallback: centered 82% of primary display workArea
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.round(wa.width * 0.82);
  const height = Math.round(wa.height * 0.82);
  return {
    bounds: {
      x: wa.x + Math.round((wa.width - width) / 2),
      y: wa.y + Math.round((wa.height - height) / 2),
      width,
      height
    },
    isMaximized: false
  };
}

function sendTrackerCmd(cmd) {
  if (trackerProc && !trackerProc.killed && trackerProc.stdin && trackerProc.stdin.writable) {
    try {
      trackerProc.stdin.write(cmd + '\n');
    } catch {}
  }
}

function launchTargetExe() {
  if (targetSpawned) return;
  if (!config.targetExe || !fs.existsSync(config.targetExe)) {
    console.warn('[main] Target executable not found:', config.targetExe);
    return;
  }
  try {
    targetSpawned = true;
    platform.launchTarget(config.targetExe, config.targetArgs);
  } catch (err) {
    console.error('[main] Failed to launch Antigravity:', err);
  }
}

function startTracker(win) {
  if (!fs.existsSync(TRACKER_BIN)) return;

  trackerProc = spawn(TRACKER_BIN, platform.getTrackerArgs(config.targetProcess, win), {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });

  const rl = readline.createInterface({ input: trackerProc.stdout });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      if (msg.event === 'revealReady') return;

      trackerState = msg;
      if (msg.found && splashWin && !splashWin.isDestroyed()) {
        const isMaximized = Boolean(msg.maximized);
        splashWin.webContents.send('window:mode', { isMaximized, platform: process.platform });

        if (platform.shouldMainSyncBounds() && !msg.minimized && msg.w >= 350 && msg.h >= 250) {
          const dipRect = platform.toDipRect({ x: msg.x, y: msg.y, width: msg.w, height: msg.h });
          splashWin.setBounds(isMaximized ? dipRect : expandWindowedBounds(dipRect), false);
        }
      }
    } catch {}
  });

  trackerProc.stderr.on('data', (chunk) => {
    const msg = chunk.toString().trim();
    if (msg) console.error('[tracker]', msg);
  });

  trackerProc.on('exit', () => {
    trackerProc = null;
  });

  sendTrackerCmd('SYNC_ON');
}

function createSplashWindow() {
  const { bounds, isMaximized } = resolveInitialWindowGeometry();
  initialIsMaximized = isMaximized;

  splashWin = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  platform.configureSplashWindow(splashWin);
  splashWin.loadFile(activeTheme.entry);
  startTracker(splashWin);

  // Cold start: launch Antigravity behind the splash so it finishes booting in parallel
  spawnTimer = setTimeout(() => {
    if (!hasExistingTargetWindow() && !targetSpawned) {
      launchTargetExe();
    }
  }, 400);

  splashWin.on('closed', () => {
    splashWin = null;
  });
}

function runSmokeTest() {
  loadConfig();
  if (!activeTheme || !fs.existsSync(activeTheme.entry)) {
    throw new Error('Missing active theme entry file');
  }
  if (!fs.existsSync(path.join(__dirname, 'preload.js'))) {
    throw new Error('Missing src/preload.js');
  }
  if (!fs.existsSync(TRACKER_BIN)) {
    throw new Error(`Missing native tracker binary: ${TRACKER_BIN}`);
  }
  const checkOut = execFileSync(TRACKER_BIN, ['--check'], { encoding: 'utf8', windowsHide: true }).trim();
  if (checkOut !== 'OK') {
    throw new Error(`Unexpected tracker --check output: ${checkOut}`);
  }
  const findOut = execFileSync(TRACKER_BIN, ['--find', config.targetProcess || 'Antigravity'], {
    encoding: 'utf8',
    windowsHide: true
  }).trim();
  JSON.parse(findOut);
  resolveInitialWindowGeometry();

  console.log(`SMOKE_TEST_OK theme=${activeTheme.id} platform=${process.platform}`);
  app.exit(0);
}

app.on('second-instance', () => {
  if (splashWin && !splashWin.isDestroyed()) {
    splashWin.focus();
  }
});

app.whenReady().then(() => {
  if (isSmokeTest) {
    runSmokeTest();
    return;
  }

  loadConfig();
  createSplashWindow();

  ipcMain.handle('splash:getInitialState', () => ({
    config,
    theme: activeTheme.manifest,
    platform: process.platform,
    isMaximized: initialIsMaximized
  }));

  ipcMain.on('splash:prepareReveal', () => {
    if (spawnTimer) {
      clearTimeout(spawnTimer);
      spawnTimer = null;
    }
    if (!hasExistingTargetWindow() && !targetSpawned) {
      launchTargetExe();
    }
    if (splashWin && !splashWin.isDestroyed()) {
      splashWin.setIgnoreMouseEvents(true);
    }
    sendTrackerCmd('PREPARE_REVEAL');
  });

  ipcMain.on('splash:finished', () => {
    if (!hasExistingTargetWindow() && !targetSpawned && (!config.targetExe || !fs.existsSync(config.targetExe))) {
      if (splashWin && !splashWin.isDestroyed()) {
        splashWin.hide();
      }
      const picked = platform.pickTargetDialog();
      if (picked && fs.existsSync(picked)) {
        config.targetExe = picked;
        saveConfigPatch({ targetExe: picked });
        launchTargetExe();
      }
    }
    app.quit();
  });
});

app.on('before-quit', () => {
  if (spawnTimer) clearTimeout(spawnTimer);
  sendTrackerCmd('QUIT');
  if (trackerProc && !trackerProc.killed) {
    try { trackerProc.kill(); } catch {}
  }
});

app.on('window-all-closed', () => {
  if (!isSmokeTest) {
    app.quit();
  }
});
