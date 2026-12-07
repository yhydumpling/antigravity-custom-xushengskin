(() => {
  const stage = document.getElementById('stage');
  const darkBg = document.getElementById('darkBg');
  const sceneWrap = document.getElementById('sceneWrap');
  const xushengVideo = document.getElementById('xushengVideo');
  const impactFlash = document.getElementById('impactFlash');
  const wushuangVideo = document.getElementById('wushuangVideo');
  const fxCanvas = document.getElementById('fxCanvas');
  const subtitleBox = document.getElementById('subtitleBox');
  const subtitleText = document.getElementById('subtitleText');
  const splitLayer = document.getElementById('splitLayer');
  const splitTop = document.getElementById('splitTop');
  const splitBottom = document.getElementById('splitBottom');

  // Exact timeline synced to sgs_xusheng.webm (impact slam at 4.38s, bullet-time flames until ~6.95s)
  const T_IMPACT = 4.38;
  const T_SPLIT_AFTER_WUSHUANG = 2.68;

  let config = {
    introVolume: 0.55
  };

  let rafId = 0;
  let finishing = false;
  let impactTriggered = false;
  let wushuangStarted = false;
  let activeSubKey = '';

  let audioCtx = null;
  let voiceBuf = null;
  let wushuangBuf = null;
  let activeNodes = [];

  const embers = [];

  function setWindowMode(isMaximized, platform) {
    document.body.classList.toggle('maximized', Boolean(isMaximized));
    document.body.classList.toggle('windowed', !isMaximized);
    if (platform) {
      document.body.classList.toggle('platform-darwin', platform === 'darwin');
      document.body.classList.toggle('platform-win32', platform === 'win32');
    }
  }

  async function initAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    const [vBuf, wBuf] = await Promise.all([
      loadAudioBuffer('assets/sgs_voice_xusheng.wav'),
      loadAudioBuffer('assets/sgs_wushuang.wav')
    ]);
    voiceBuf = vBuf;
    wushuangBuf = wBuf;
  }

  async function loadAudioBuffer(relPath) {
    if (!audioCtx) return null;
    try {
      const resp = await fetch(relPath);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      return await audioCtx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  function playBuffer(buf, gainVal) {
    if (!audioCtx || !buf) return;
    try {
      const src = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();
      src.buffer = buf;
      gain.gain.setValueAtTime(Math.max(0, Math.min(1.5, gainVal)), audioCtx.currentTime);
      src.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(0);
      activeNodes.push({ src, gain });
    } catch {}
  }

  function fadeOutAudio(durationSec) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (const item of activeNodes) {
      try {
        item.gain.gain.cancelScheduledValues(now);
        item.gain.gain.setValueAtTime(item.gain.gain.value, now);
        item.gain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
      } catch {}
    }
  }

  function spawnEmbers(count, burst = false) {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    for (let i = 0; i < count; i++) {
      embers.push({
        x: burst ? w * (0.28 + Math.random() * 0.44) : Math.random() * w,
        y: burst ? h * (0.35 + Math.random() * 0.38) : h + Math.random() * 60,
        vx: burst ? (Math.random() - 0.5) * 340 : (Math.random() - 0.35) * 55,
        vy: burst ? -80 - Math.random() * 260 : -45 - Math.random() * 110,
        r: burst ? 1.6 + Math.random() * 3.4 : 1.0 + Math.random() * 2.4,
        life: 1,
        decay: burst ? 0.55 + Math.random() * 0.75 : 0.25 + Math.random() * 0.4,
        hue: 16 + Math.random() * 32
      });
    }
  }

  function renderEmbers(dt) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (fxCanvas.width !== targetW || fxCanvas.height !== targetH) {
      fxCanvas.width = targetW;
      fxCanvas.height = targetH;
    }
    const ctx = fxCanvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (embers.length < 48 && Math.random() < 0.45) {
      spawnEmbers(2, false);
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= 0.985;
      e.vy -= 18 * dt;
      e.life -= e.decay * dt;
      if (e.life <= 0 || e.y < -30) {
        embers.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, e.life * 1.25);
      const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 3.2);
      grad.addColorStop(0, `hsla(${e.hue + 18}, 100%, 92%, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.4, `hsla(${e.hue}, 100%, 58%, ${(alpha * 0.75).toFixed(3)})`);
      grad.addColorStop(1, `hsla(${e.hue - 8}, 100%, 40%, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function showSubtitle(key, text) {
    if (!key) {
      activeSubKey = '';
      subtitleBox.classList.remove('visible');
      return;
    }
    if (activeSubKey !== key) {
      activeSubKey = key;
      subtitleText.textContent = text;
    }
    subtitleBox.classList.add('visible');
  }

  function drawCover(ctx, videoEl, cw, ch) {
    const vw = videoEl.videoWidth || 1920;
    const vh = videoEl.videoHeight || 1080;
    const scale = Math.max(cw / vw, ch / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;
    ctx.drawImage(videoEl, dx, dy, dw, dh);
  }

  function drawContainScaled(ctx, videoEl, cw, ch, extraScale) {
    const vw = videoEl.videoWidth || 1920;
    const vh = videoEl.videoHeight || 1080;
    const scale = Math.min(cw / vw, ch / vh) * extraScale;
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;
    ctx.drawImage(videoEl, dx, dy, dw, dh);
  }

  function captureSplitHalves() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);

    for (const canvas of [splitTop, splitBottom]) {
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#080302';
      ctx.fillRect(0, 0, cw, ch);
      if (xushengVideo.readyState >= 2) {
        drawCover(ctx, xushengVideo, cw, ch);
      }
      if (wushuangStarted && wushuangVideo.readyState >= 2 && !wushuangVideo.ended) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        drawContainScaled(ctx, wushuangVideo, cw, ch, 1.06);
        ctx.restore();
      }
    }
  }

  function triggerImpact() {
    if (impactTriggered) return;
    impactTriggered = true;

    sceneWrap.classList.add('shaking');
    impactFlash.classList.add('flashing');
    spawnEmbers(46, true);
    showSubtitle('', '');

    wushuangStarted = true;
    wushuangVideo.currentTime = 0;
    wushuangVideo.classList.add('active');
    wushuangVideo.play().catch(() => {});
    playBuffer(wushuangBuf, (config.introVolume || 0.55) * 1.15);
  }

  function finishAndReveal(skipped = false) {
    if (finishing) return;
    finishing = true;
    if (rafId) cancelAnimationFrame(rafId);

    if (skipped) {
      fadeOutAudio(0.24);
      window.launcherAPI.requestReveal();
      stage.classList.add('revealing-fast');
      setTimeout(() => {
        window.launcherAPI.notifyFinished();
      }, 300);
      return;
    }

    fadeOutAudio(0.65);
    captureSplitHalves();
    splitLayer.classList.add('active', 'seam-flash');
    darkBg.style.opacity = '0';
    sceneWrap.style.opacity = '0';

    window.launcherAPI.requestReveal();

    setTimeout(() => {
      splitLayer.classList.add('splitting');
      setTimeout(() => {
        window.launcherAPI.notifyFinished();
      }, 820);
    }, 95);
  }

  async function startSequence() {
    await initAudio().catch(() => {});

    xushengVideo.currentTime = 0;
    await xushengVideo.play().catch(() => {});
    xushengVideo.classList.add('ready');

    playBuffer(voiceBuf, (config.introVolume || 0.55) * 1.08);
    spawnEmbers(18, false);

    let lastNow = performance.now();
    const startWall = lastNow;

    const tick = (now) => {
      if (finishing) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      renderEmbers(dt);

      const vt = xushengVideo.currentTime || (now - startWall) / 1000;

      if (!impactTriggered) {
        if (vt >= 0.15 && vt < 2.65) {
          showSubtitle('l1', '区区数百魏军');
        } else if (vt >= 2.70 && vt < T_IMPACT) {
          showSubtitle('l2', '看我一击灭之！');
        } else {
          showSubtitle('', '');
        }

        if (vt >= T_IMPACT) {
          triggerImpact();
        }
      }

      if (wushuangStarted) {
        const wt = wushuangVideo.currentTime || 0;
        if (wt >= T_SPLIT_AFTER_WUSHUANG || wushuangVideo.ended) {
          finishAndReveal(false);
          return;
        }
      }

      if ((now - startWall) / 1000 > 8.6) {
        finishAndReveal(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  wushuangVideo.addEventListener('ended', () => {
    if (wushuangStarted) finishAndReveal(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') finishAndReveal(true);
  });

  window.addEventListener('dblclick', () => finishAndReveal(true));

  window.launcherAPI.onWindowMode((st) => {
    if (st) setWindowMode(Boolean(st.isMaximized), st.platform);
  });

  async function bootstrap() {
    const state = await window.launcherAPI.getInitialState();
    if (state && state.config) config = { ...config, ...state.config };
    setWindowMode(Boolean(state && state.isMaximized), state && state.platform);
    startSequence();
  }

  bootstrap();
})();
