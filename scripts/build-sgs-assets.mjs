#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'themes', 'sgs-xusheng', 'assets');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith('--')) {
      const name = key.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[name] = val;
    }
  }
  return args;
}

function runFfmpeg(ffArgs) {
  execFileSync('ffmpeg', ffArgs, { stdio: 'inherit' });
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.xusheng && !opts.wushuang && !opts.voice) {
  console.log(`Usage:
  node scripts/build-sgs-assets.mjs \\
    --xusheng  "<path/to/xusheng.mp4>" \\
    --wushuang "<path/to/wushuang-green-screen.mp4>" \\
    --voice    "<path/to/voice.mp4-or-wav>"

Optional timing overrides:
  --intro-start 0.35 --intro-end 3.55
  --special-start 18.10 --impact-time 19.48 --special-end 20.375
  --wushuang-start 1.92 --wushuang-dur 3.28 --erase-watermark true
  --voice-start 7.45 --voice-dur 5.45 --voice-tempo 1.10
`);
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });

if (opts.xusheng) {
  const src = path.resolve(opts.xusheng);
  if (!fs.existsSync(src)) throw new Error(`Missing --xusheng file: ${src}`);
  const introStart = Number(opts['intro-start'] ?? 0.35);
  const introEnd = Number(opts['intro-end'] ?? 3.55);
  const spStart = Number(opts['special-start'] ?? 18.10);
  const impactT = Number(opts['impact-time'] ?? 19.48);
  const spEnd = Number(opts['special-end'] ?? 20.375);
  const xfadeDur = 0.14;
  const xfadeOffset = Math.max(0.1, Number((introEnd - introStart - xfadeDur).toFixed(3)));

  console.log('[build-sgs-assets] Encoding sgs_xusheng.webm (1080p 60fps + slow-mo flames)...');
  const filter = [
    `[0:v]trim=start=${introStart}:end=${introEnd},setpts=PTS-STARTPTS,fps=60,scale=1920:1080:flags=lanczos[v1]`,
    `[0:v]trim=start=${spStart}:end=${impactT},setpts=PTS-STARTPTS,fps=60,scale=1920:1080:flags=lanczos[v2]`,
    `[0:v]trim=start=${impactT}:end=${spEnd},setpts=(PTS-STARTPTS)*2.8,fps=60,scale=1920:1080:flags=lanczos[v3]`,
    `[v1][v2]xfade=transition=fade:duration=${xfadeDur}:offset=${xfadeOffset}[v12]`,
    `[v12][v3]concat=n=2:v=1:a=0,format=yuv420p[vout]`
  ].join(';');

  runFfmpeg([
    '-y',
    '-hwaccel', 'auto',
    '-i', src,
    '-filter_complex', filter,
    '-map', '[vout]',
    '-c:v', 'libvpx-vp9',
    '-crf', '22',
    '-b:v', '0',
    '-row-mt', '1',
    '-deadline', 'good',
    '-cpu-used', '2',
    '-an',
    path.join(outDir, 'sgs_xusheng.webm')
  ]);
}

if (opts.wushuang) {
  const src = path.resolve(opts.wushuang);
  if (!fs.existsSync(src)) throw new Error(`Missing --wushuang file: ${src}`);
  const start = String(opts['wushuang-start'] ?? '1.92');
  const dur = Number(opts['wushuang-dur'] ?? 3.28);
  const eraseWatermark = opts['erase-watermark'] !== 'false';
  const vfParts = [];
  if (eraseWatermark) {
    vfParts.push('drawbox=x=0:y=0:w=450:h=160:color=0x00ff00@1:t=fill');
  }
  vfParts.push('format=rgba,colorkey=0x00ff00:0.28:0.12,despill=green:mix=0.55:expand=0');

  console.log('[build-sgs-assets] Keying sgs_wushuang.webm (VP9 Alpha)...');
  runFfmpeg([
    '-y',
    '-ss', start,
    '-t', String(dur),
    '-i', src,
    '-vf', vfParts.join(','),
    '-c:v', 'libvpx-vp9',
    '-pix_fmt', 'yuva420p',
    '-b:v', '3M',
    '-crf', '24',
    '-auto-alt-ref', '0',
    '-an',
    path.join(outDir, 'sgs_wushuang.webm')
  ]);

  console.log('[build-sgs-assets] Extracting sgs_wushuang.wav...');
  const fadeOutStart = Math.max(0.1, Number((dur - 0.25).toFixed(2)));
  runFfmpeg([
    '-y',
    '-ss', start,
    '-t', String(dur),
    '-i', src,
    '-vn',
    '-af', `afade=t=in:st=0:d=0.02,afade=t=out:st=${fadeOutStart}:d=0.25`,
    '-ar', '48000',
    '-ac', '2',
    '-c:a', 'pcm_s16le',
    path.join(outDir, 'sgs_wushuang.wav')
  ]);
}

if (opts.voice) {
  const src = path.resolve(opts.voice);
  if (!fs.existsSync(src)) throw new Error(`Missing --voice file: ${src}`);
  const start = String(opts['voice-start'] ?? '7.45');
  const dur = Number(opts['voice-dur'] ?? 5.45);
  const tempo = Number(opts['voice-tempo'] ?? 1.10);
  const effectiveDur = dur / tempo;
  const fadeOutStart = Math.max(0.1, Number((effectiveDur - 0.30).toFixed(2)));

  console.log('[build-sgs-assets] Extracting sgs_voice_xusheng.wav...');
  runFfmpeg([
    '-y',
    '-ss', start,
    '-t', String(dur),
    '-i', src,
    '-vn',
    '-af', `atempo=${tempo},afade=t=in:st=0:d=0.03,afade=t=out:st=${fadeOutStart}:d=0.30`,
    '-ar', '48000',
    '-ac', '2',
    '-c:a', 'pcm_s16le',
    path.join(outDir, 'sgs_voice_xusheng.wav')
  ]);
}

console.log(`[build-sgs-assets] Done! Generated assets in ${outDir}`);
