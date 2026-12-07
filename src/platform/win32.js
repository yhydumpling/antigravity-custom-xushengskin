const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { shell, screen, dialog } = require('electron');

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const ROAMING_APP_DATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');

function getDefaultTargetExe() {
  return path.join(LOCAL_APP_DATA, 'Programs', 'antigravity', 'Antigravity.exe');
}

function getDefaultWindowStatePath() {
  return path.join(ROAMING_APP_DATA, 'Antigravity', 'window_state.json');
}

function getTrackerPath(rootDir) {
  return path.join(rootDir, 'native', 'win-tracker.exe');
}

function findShortcutTarget(dir, maxDepth = 2) {
  if (!dir || !fs.existsSync(dir) || maxDepth < 0) return '';
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isFile() && /^antigravity.*\.lnk$/i.test(ent.name)) {
        try {
          const link = shell.readShortcutLink(full);
          if (link && link.target && /antigravity\.exe$/i.test(link.target) && fs.existsSync(link.target)) {
            return link.target;
          }
        } catch {}
      }
    }
    if (maxDepth > 0) {
      for (const ent of entries) {
        if (ent.isDirectory()) {
          const nested = findShortcutTarget(path.join(dir, ent.name), maxDepth - 1);
          if (nested) return nested;
        }
      }
    }
  } catch {}
  return '';
}

function autoDetectTargetExe() {
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';
  const programData = process.env.ProgramData || 'C:\\ProgramData';

  const candidates = [
    path.join(LOCAL_APP_DATA, 'Programs', 'antigravity', 'Antigravity.exe'),
    path.join(LOCAL_APP_DATA, 'Antigravity', 'Antigravity.exe'),
    path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
    path.join(programFilesX86, 'Antigravity', 'Antigravity.exe'),
    'D:\\Programs\\Antigravity\\Antigravity.exe',
    'D:\\Antigravity\\Antigravity.exe'
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }

  const shortcutDirs = [
    path.join(os.homedir(), 'Desktop'),
    path.join(publicDir, 'Desktop'),
    path.join(ROAMING_APP_DATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];
  for (const dir of shortcutDirs) {
    const target = findShortcutTarget(dir, 2);
    if (target) return target;
  }

  try {
    const whereOut = execFileSync('where.exe', ['Antigravity.exe'], { encoding: 'utf8', windowsHide: true }).trim();
    const first = whereOut.split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
    if (first) return first;
  } catch {}

  return '';
}

function launchTarget(targetExe, targetArgs) {
  const args = Array.isArray(targetArgs) ? targetArgs : [];
  const child = spawn(targetExe, args, {
    cwd: path.dirname(targetExe),
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  });
  child.unref();
}

function getTrackerArgs(targetProcess, splashWin) {
  const hwndDecimal = splashWin.getNativeWindowHandle().readBigUInt64LE(0).toString();
  return [targetProcess || 'Antigravity', hwndDecimal];
}

function toDipRect(rawRect) {
  return screen.screenToDipRect(null, rawRect);
}

function shouldMainSyncBounds() {
  // On Windows, win-tracker.exe moves the splash HWND directly via SetWindowPos for zero-jitter sync.
  return false;
}

function configureSplashWindow(splashWin) {
  splashWin.setAlwaysOnTop(true, 'screen-saver');
}

function pickTargetDialog() {
  const picked = dialog.showOpenDialogSync({
    title: '未找到 Antigravity.exe，请手动选择程序路径',
    buttonLabel: '选择并启动',
    filters: [{ name: 'Antigravity 主程序', extensions: ['exe'] }],
    properties: ['openFile']
  });
  return picked && picked[0] ? picked[0] : '';
}

module.exports = {
  platformName: 'win32',
  getDefaultTargetExe,
  getDefaultWindowStatePath,
  getTrackerPath,
  autoDetectTargetExe,
  launchTarget,
  getTrackerArgs,
  toDipRect,
  shouldMainSyncBounds,
  configureSplashWindow,
  pickTargetDialog
};
