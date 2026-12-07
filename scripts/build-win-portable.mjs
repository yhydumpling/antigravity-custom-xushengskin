import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
const releaseDir = path.join(rootDir, 'release');
const stageName = 'Antigravity-Custom-Splash-win-x64';
const stageDir = path.join(releaseDir, stageName);
const appDir = path.join(stageDir, 'resources', 'app');
const zipPath = path.join(releaseDir, `${stageName}.zip`);
const trackerExe = path.join(rootDir, 'native', 'win-tracker.exe');

if (process.platform !== 'win32') {
  throw new Error('build-win-portable.mjs must be run on Windows.');
}

if (!fs.existsSync(path.join(electronDistDir, 'electron.exe'))) {
  throw new Error(`Missing Electron runtime at ${electronDistDir}. Run npm install first.`);
}

// Compile native/win-tracker.exe via Windows built-in .NET csc.exe if needed
if (!fs.existsSync(trackerExe)) {
  const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
  if (!fs.existsSync(cscPath)) {
    throw new Error(`Missing C# compiler at ${cscPath}`);
  }
  console.log('[build-win] Compiling native/win-tracker.exe...');
  execFileSync(cscPath, ['/nologo', '/optimize', `/out:${trackerExe}`, path.join(rootDir, 'native', 'win-tracker.cs')], {
    stdio: 'inherit'
  });
}

fs.rmSync(stageDir, { recursive: true, force: true });
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
fs.mkdirSync(stageDir, { recursive: true });

console.log('[build-win] Copying Electron runtime...');
fs.cpSync(electronDistDir, stageDir, { recursive: true });

const origExe = path.join(stageDir, 'electron.exe');
const brandedExe = path.join(stageDir, 'AntigravitySplash.exe');
fs.renameSync(origExe, brandedExe);

const defaultAsar = path.join(stageDir, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) fs.unlinkSync(defaultAsar);

console.log('[build-win] Copying application sources & themes...');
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
fs.copyFileSync(trackerExe, path.join(appDir, 'native', 'win-tracker.exe'));

fs.copyFileSync(path.join(rootDir, 'config.example.json'), path.join(stageDir, 'config.json'));
fs.copyFileSync(path.join(rootDir, 'launch.vbs'), path.join(stageDir, 'launch.vbs'));
fs.copyFileSync(path.join(rootDir, 'README.md'), path.join(stageDir, 'README.md'));
fs.copyFileSync(path.join(rootDir, 'scripts', 'create-win-shortcut.ps1'), path.join(stageDir, 'install-shortcut.ps1'));

const batContent = [
  '@echo off',
  'chcp 65001 >nul',
  'cd /d "%~dp0"',
  'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-shortcut.ps1"',
  'pause',
  ''
].join('\r\n');
fs.writeFileSync(path.join(stageDir, '安装桌面快捷方式.bat'), batContent, 'utf8');

console.log('[build-win] Running smoke test...');
const smokePs = [
  `$out = Join-Path $env:TEMP 'agy_custom_splash_smoke_out.txt';`,
  `$err = Join-Path $env:TEMP 'agy_custom_splash_smoke_err.txt';`,
  `$p = Start-Process -FilePath '${brandedExe.replace(/'/g, "''")}' -ArgumentList '--smoke-test' -WorkingDirectory '${stageDir.replace(/'/g, "''")}' -Wait -PassThru -RedirectStandardOutput $out -RedirectStandardError $err;`,
  `$stdout = (Get-Content $out -Raw) -replace "\`r\`n$",'';`,
  `$stderr = Get-Content $err -Raw;`,
  `Remove-Item $out,$err -Force -ErrorAction SilentlyContinue;`,
  `Write-Output "EXIT_CODE=$($p.ExitCode)";`,
  `Write-Output "STDOUT=$stdout";`,
  `Write-Output "STDERR=$stderr";`,
  `if ($p.ExitCode -ne 0) { exit $p.ExitCode }`
].join(' ');
const smokeOut = execFileSync('powershell.exe', ['-NoProfile', '-Command', smokePs], { encoding: 'utf8' });
console.log(smokeOut.trim());
if (!smokeOut.includes('SMOKE_TEST_OK')) {
  throw new Error('Windows smoke test did not emit SMOKE_TEST_OK');
}

console.log('[build-win] Creating portable zip...');
const zipPs = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${stageDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $true)`;
execFileSync('powershell.exe', ['-NoProfile', '-Command', zipPs], { stdio: 'inherit' });

const st = fs.statSync(zipPath);
console.log(`[build-win] Created ${zipPath} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
