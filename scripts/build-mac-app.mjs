import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronAppSrc = path.join(rootDir, 'node_modules', 'electron', 'dist', 'Electron.app');
const releaseDir = path.join(rootDir, 'release');
const arch = process.arch; // 'arm64' or 'x64'
const stageName = `Antigravity-Custom-Splash-mac-${arch}`;
const stageDir = path.join(releaseDir, stageName);
const targetApp = path.join(stageDir, 'Antigravity Splash.app');
const resourcesDir = path.join(targetApp, 'Contents', 'Resources');
const appDir = path.join(resourcesDir, 'app');
const zipPath = path.join(releaseDir, `${stageName}.zip`);
const trackerSrc = path.join(rootDir, 'native', 'mac-tracker.swift');
const trackerOut = path.join(rootDir, 'native', 'mac-tracker');

if (process.platform !== 'darwin') {
  throw new Error('build-mac-app.mjs must be run on macOS.');
}

if (!fs.existsSync(electronAppSrc)) {
  throw new Error(`Missing Electron.app at ${electronAppSrc}. Run npm install first.`);
}

console.log('[build-mac] Compiling native/mac-tracker...');
try {
  // Attempt universal (arm64 + x86_64) Swift binary first
  const armBin = `${trackerOut}.arm64`;
  const x64Bin = `${trackerOut}.x64`;
  execFileSync('swiftc', ['-O', '-target', 'arm64-apple-macosx12.0', trackerSrc, '-o', armBin], { stdio: 'inherit' });
  execFileSync('swiftc', ['-O', '-target', 'x86_64-apple-macosx12.0', trackerSrc, '-o', x64Bin], { stdio: 'inherit' });
  execFileSync('lipo', ['-create', armBin, x64Bin, '-output', trackerOut], { stdio: 'inherit' });
  fs.unlinkSync(armBin);
  fs.unlinkSync(x64Bin);
} catch {
  console.warn('[build-mac] Universal swiftc build unavailable, compiling for host architecture...');
  execFileSync('swiftc', ['-O', trackerSrc, '-o', trackerOut], { stdio: 'inherit' });
}
fs.chmodSync(trackerOut, 0o755);

fs.rmSync(stageDir, { recursive: true, force: true });
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
fs.mkdirSync(stageDir, { recursive: true });

console.log('[build-mac] Copying Electron.app bundle (preserving symlinks)...');
execFileSync('ditto', [electronAppSrc, targetApp], { stdio: 'inherit' });

const defaultAsar = path.join(resourcesDir, 'default_app.asar');
if (fs.existsSync(defaultAsar)) fs.unlinkSync(defaultAsar);

console.log('[build-mac] Bundling app sources & themes...');
fs.mkdirSync(appDir, { recursive: true });
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify({ name: pkg.name, version: pkg.version, description: pkg.description, main: pkg.main }, null, 2) + '\n',
  'utf8'
);

fs.cpSync(path.join(rootDir, 'src'), path.join(appDir, 'src'), { recursive: true });
fs.cpSync(path.join(rootDir, 'themes'), path.join(appDir, 'themes'), { recursive: true });
fs.mkdirSync(path.join(appDir, 'native'), { recursive: true });
fs.copyFileSync(trackerOut, path.join(appDir, 'native', 'mac-tracker'));
fs.chmodSync(path.join(appDir, 'native', 'mac-tracker'), 0o755);
fs.copyFileSync(path.join(rootDir, 'config.example.json'), path.join(appDir, 'config.json'));

// Update Info.plist metadata (hide Dock icon via LSUIElement = true)
const plistPath = path.join(targetApp, 'Contents', 'Info.plist');
const plistEdits = [
  ['Set :CFBundleName Antigravity Splash'],
  ['Set :CFBundleDisplayName Antigravity Splash'],
  ['Set :CFBundleIdentifier io.github.yhydumpling.antigravity-custom-xushengskin'],
  [`Set :CFBundleShortVersionString ${pkg.version}`],
  ['Add :LSUIElement bool true']
];
for (const [cmd] of plistEdits) {
  try {
    execFileSync('/usr/libexec/PlistBuddy', ['-c', cmd, plistPath], { stdio: 'ignore' });
  } catch {
    if (cmd.startsWith('Add :LSUIElement')) {
      execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Set :LSUIElement true', plistPath], { stdio: 'ignore' });
    }
  }
}

console.log('[build-mac] Applying ad-hoc codesign...');
execFileSync('codesign', ['--force', '--deep', '--sign', '-', targetApp], { stdio: 'inherit' });

console.log('[build-mac] Running smoke test...');
const macExec = path.join(targetApp, 'Contents', 'MacOS', 'Electron');
const smokeOut = execFileSync(macExec, ['--smoke-test'], { encoding: 'utf8' });
console.log(smokeOut.trim());
if (!smokeOut.includes('SMOKE_TEST_OK')) {
  throw new Error('macOS smoke test did not emit SMOKE_TEST_OK');
}

fs.copyFileSync(path.join(rootDir, 'README.md'), path.join(stageDir, 'README.md'));

console.log('[build-mac] Creating macOS zip via ditto...');
execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', stageDir, zipPath], { stdio: 'inherit' });

const st = fs.statSync(zipPath);
console.log(`[build-mac] Created ${zipPath} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
