const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { dialog } = require('electron');

function getDefaultTargetExe() {
  return '/Applications/Antigravity.app';
}

function getDefaultWindowStatePath() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'window_state.json');
}

function getTrackerPath(rootDir) {
  return path.join(rootDir, 'native', 'mac-tracker');
}

function autoDetectTargetExe() {
  const candidates = [
    '/Applications/Antigravity.app',
    path.join(os.homedir(), 'Applications', 'Antigravity.app'),
    '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
    path.join(os.homedir(), 'Applications', 'Antigravity.app', 'Contents', 'MacOS', 'Antigravity')
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return '';
}

function launchTarget(targetExe, targetArgs) {
  const args = Array.isArray(targetArgs) ? targetArgs : [];
  if (targetExe.endsWith('.app')) {
    const openArgs = ['-a', targetExe];
    if (args.length > 0) {
      openArgs.push('--args', ...args);
    }
    const child = spawn('/usr/bin/open', openArgs, {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    return;
  }
  const child = spawn(targetExe, args, {
    cwd: path.dirname(targetExe),
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
}

function getTrackerArgs(targetProcess) {
  return [targetProcess || 'Antigravity'];
}

function toDipRect(rawRect) {
  // CoreGraphics CGWindowBounds already returns macOS display points (DIP).
  return {
    x: Math.round(rawRect.x),
    y: Math.round(rawRect.y),
    width: Math.round(rawRect.width),
    height: Math.round(rawRect.height)
  };
}

function shouldMainSyncBounds() {
  // On macOS, main process applies bounds updates emitted by mac-tracker.
  return true;
}

function configureSplashWindow(splashWin) {
  splashWin.setAlwaysOnTop(true, 'screen-saver');
  splashWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
}

function pickTargetDialog() {
  const picked = dialog.showOpenDialogSync({
    title: '未找到 Antigravity.app，请手动选择应用程序',
    buttonLabel: '选择并启动',
    defaultPath: '/Applications',
    properties: ['openFile']
  });
  return picked && picked[0] ? picked[0] : '';
}

module.exports = {
  platformName: 'darwin',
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
