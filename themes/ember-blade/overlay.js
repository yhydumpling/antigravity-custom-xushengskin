(() => {
  const stage = document.getElementById('stage');
  const sceneWrap = document.getElementById('sceneWrap');
  const fxCanvas = document.getElementById('fxCanvas');
  const centerTitle = document.getElementById('centerTitle');
  const titleSub = document.getElementById('titleSub');
  const splitLayer = document.getElementById('splitLayer');
  const splitTop = document.getElementById('splitTop');
  const splitBottom = document.getElementById('splitBottom');

  let config = { userName: 'Starfarer', introVolume: 0.55 };
  let rafId = 0;
  let finishing = false;
  let slashed = false;
  const embers = [];

  function setWindowMode(isMaximized, platform) {
    document.body.classList.toggle('maximized', Boolean(isMaximized));
    document.body.classList.toggle('windowed', !isMaximized);
    if (platform) {
      document.body.classList.toggle('platform-darwin', platform === 'darwin');
      document.body.classList.toggle('platform-win32', platform === 'win32');
    }
  }

  function playProceduralSlashSfx(vol) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || vol <= 0.01) return;
    try {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Low sub boom
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      gain.gain.setValueAtTime(vol * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.68);

      // Filtered noise blade sweep
      const len = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.32);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.55, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    } catch {}
  }

  function spawnEmbers(count, burst = false) {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    for (let i = 0; i < count; i++) {
      embers.push({
        x: burst ? w * (0.2 + Math.random() * 0.6) : Math.random() * w,
        y: burst ? h * (0.28 + Math.random() * 0.44) : h + Math.random() * 40,
        vx: burst ? (Math.random() - 0.5) * 420 : (Math.random() - 0.35) * 60,
        vy: burst ? -90 - Math.random() * 280 : -55 - Math.random() * 120,
        r: burst ? 1.8 + Math.random() * 3.5 : 1.0 + Math.random() * 2.5,
        life: 1,
        decay: burst ? 0.55 + Math.random() * 0.65 : 0.28 + Math.random() * 0.35,
        hue: 16 + Math.random() * 32
      });
    }
  }

  function renderFrame(elapsed, dt) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (fxCanvas.width !== cw || fxCanvas.height !== ch) {
      fxCanvas.width = cw;
      fxCanvas.height = ch;
    }
    const ctx = fxCanvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Warm forge core glow
    const pulse = 0.72 + 0.28 * Math.sin(elapsed * 3.6);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, Math.max(w, h) * 0.52);
    g.addColorStop(0, `rgba(255, 130, 42, ${(0.22 * pulse).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(180, 38, 12, ${(0.12 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (embers.length < 64 && Math.random() < 0.6) {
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
      const a = Math.min(1, e.life * 1.2);
      const eg = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 3.4);
      eg.addColorStop(0, `hsla(${e.hue + 20}, 100%, 92%, ${a.toFixed(3)})`);
      eg.addColorStop(0.45, `hsla(${e.hue}, 100%, 56%, ${(a * 0.72).toFixed(3)})`);
      eg.addColorStop(1, `hsla(${e.hue - 10}, 100%, 35%, 0)`);
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function captureSplitHalves() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    for (const c of [splitTop, splitBottom]) {
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.55, 10, cw * 0.5, ch * 0.55, Math.max(cw, ch) * 0.7);
      bg.addColorStop(0, '#1d0905');
      bg.addColorStop(0.68, '#0a0302');
      bg.addColorStop(1, '#040101');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(fxCanvas, 0, 0, cw, ch);
    }
  }

  function finishAndReveal(skipped = false) {
    if (finishing) return;
    finishing = true;
    if (rafId) cancelAnimationFrame(rafId);

    if (skipped) {
      window.launcherAPI.requestReveal();
      stage.classList.add('revealing-fast');
      setTimeout(() => window.launcherAPI.notifyFinished(), 280);
      return;
    }

    captureSplitHalves();
    splitLayer.classList.add('active', 'seam-flash');
    sceneWrap.style.opacity = '0';
    window.launcherAPI.requestReveal();

    setTimeout(() => {
      splitLayer.classList.add('splitting');
      setTimeout(() => window.launcherAPI.notifyFinished(), 780);
    }, 90);
  }

  async function bootstrap() {
    const state = await window.launcherAPI.getInitialState();
    if (state && state.config) config = { ...config, ...state.config };
    setWindowMode(Boolean(state && state.isMaximized), state && state.platform);
    titleSub.textContent = `WELCOME BACK, ${(config.userName || 'STARFARER').toUpperCase()}`;

    spawnEmbers(28, false);
    const t0 = performance.now();
    let last = t0;

    const tick = (now) => {
      if (finishing) return;
      const elapsed = (now - t0) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      renderFrame(elapsed, dt);

      if (elapsed >= 0.35) {
        centerTitle.classList.add('visible');
      }
      if (!slashed && elapsed >= 1.55) {
        slashed = true;
        sceneWrap.classList.add('shaking');
        spawnEmbers(52, true);
        playProceduralSlashSfx(config.introVolume || 0.55);
      }
      if (elapsed >= 2.65) {
        finishAndReveal(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') finishAndReveal(true);
  });
  window.addEventListener('dblclick', () => finishAndReveal(true));
  window.launcherAPI.onWindowMode((st) => {
    if (st) setWindowMode(Boolean(st.isMaximized), st.platform);
  });

  bootstrap();
})();
