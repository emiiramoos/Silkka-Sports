// Montaje v2 (estilo «Screen Studio»): toma la grabación continua de grabar.mjs y dibuja, para
// cualquier instante, la ventana del navegador sobre fondo oscuro, una cámara con resorte que se
// acerca a cada acción y sigue al cursor, desenfoque en movimientos y cortes, el cursor con su
// clic, un subtítulo breve, el gancho inicial, la portada y el cierre con el logo y la mascota.
// API: await loadRecording(json, baseUrl) · totalDuration() · await renderAt(segundos).
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = 1920, H = 1080;
  const green = '#8bfb1b', black = '#050708';
  const sans = '"Plus Jakarta Sans"';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, p) => a + (b - a) * p;
  const ease = (t, a, b) => (1 - Math.cos(Math.PI * clamp((t - a) / (b - a)))) / 2;
  const HOOK = 2.4, TITLE = 2.4, OUTRO = 3.2, CUT = 0.3;

  // Mundo: la pantalla grabada ocupa (0,0)–(SW,SH); arriba la barra del navegador y un bisel.
  let SW = 1440, SH = 900;
  const BAR = 40, BEZEL = 12;
  let scene, fit, rec, base, segments, total, track, captions, clicks, moves, brand, backdrop, world;
  const cache = new Map();

  async function image(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }

  async function loadBrand() {
    const [icon, word] = await Promise.all(['icon', 'wordmark'].map((n) => image('/apps/web/public/brand/silkka-' + n + '.svg')));
    const star = document.createElement('canvas');
    star.width = 1044; star.height = 918;
    const m = star.getContext('2d');
    m.drawImage(icon, 0, 0, star.width, star.height);
    m.globalCompositeOperation = 'source-in';
    m.fillStyle = green;
    m.fillRect(0, 0, star.width, star.height);
    return { star, word };
  }

  function makeBackdrop() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = black;
    g.fillRect(0, 0, W, H);
    for (const [x, y, r, color] of [[220, 1000, 900, 'rgba(70,110,30,.38)'], [1760, 80, 700, 'rgba(60,90,30,.18)']]) {
      const rad = g.createRadialGradient(x, y, 0, x, y, r);
      rad.addColorStop(0, color);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rad;
      g.fillRect(0, 0, W, H);
    }
    // Líneas de cancha muy tenues.
    g.strokeStyle = 'rgba(139,251,27,.045)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(W / 2, H / 2, 260, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
    return c;
  }

  // ---- Línea de tiempo: gancho · portada · grabación sin esperas · cierre ----
  function buildSegments() {
    const ev = rec.events;
    const end = ev.findLast((e) => e.kind === 'end')?.t ?? rec.frames.at(-1);
    const skips = [];
    let open = null;
    for (const e of ev) {
      if (e.kind === 'skip-start') open = e.t;
      if (e.kind === 'skip-end' && open != null) { skips.push([open, e.t]); open = null; }
    }
    const segs = [];
    const hook = ev.find((e) => e.kind === 'hook');
    if (hook) {
      const focus = ev.find((e) => e.kind === 'focus' && e.t >= hook.t)?.box;
      segs.push({ kind: 'clip', s0: hook.t - 0.2, s1: hook.t - 0.2 + HOOK, hook: true, focus });
    }
    segs.push({ kind: 'title', d: TITLE });
    let from = 0.15;
    for (const [a, b] of skips) {
      if (a > from + 0.05) segs.push({ kind: 'clip', s0: from, s1: a });
      from = b;
    }
    segs.push({ kind: 'clip', s0: from, s1: end });
    segs.push({ kind: 'end', d: OUTRO });
    let t = 0;
    for (const s of segs) {
      s.d ??= s.s1 - s.s0;
      s.t0 = t;
      t += s.d;
    }
    total = t;
    return segs;
  }

  // ---- Cámara: objetivo por eventos + resorte críticamente amortiguado en tiempo de la grabación ----
  function cursorAt(s) {
    let lo = 0, hi = moves.length - 1;
    if (s <= moves[0].t) return moves[0];
    if (s >= moves[hi].t) return moves[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (moves[m].t <= s) lo = m; else hi = m; }
    const a = moves[lo], b = moves[hi], p = (s - a.t) / (b.t - a.t || 1);
    return { x: mix(a.x, b.x, p), y: mix(a.y, b.y, p) };
  }

  function buildTrack() {
    const wide = { x: SW / 2, y: (SH - BAR) / 2, z: 1 };
    const targets = [{ t: -1, ...wide }];
    for (const e of rec.events) {
      if (e.kind === 'wide') targets.push({ t: e.t, ...wide });
      if (e.kind === 'focus') {
        const b = e.box;
        const visible = Math.max(b.w * 2.3, b.h * 7.5, 470);
        const z = e.zoom ?? clamp(scene.w / visible, 1.55, 2.45);
        targets.push({ t: e.t, x: b.x + b.w / 2, y: b.y + b.h / 2, z, follow: true });
      }
    }
    const start = -1, stop = (rec.events.at(-1)?.t ?? 0) + 1, dt = 1 / 240;
    const out = [];
    let x = wide.x, y = wide.y, z = 1, vx = 0, vy = 0, vz = 0, k = 0;
    const wP = 5.2, wZ = 4.2;
    for (let s = start, i = 0; s <= stop; s += dt, i++) {
      while (k + 1 < targets.length && targets[k + 1].t <= s) k++;
      const tg = targets[k];
      let tx = tg.x, ty = tg.y;
      if (tg.follow) {
        const c = cursorAt(s);
        tx = mix(tg.x, c.x, 0.35); ty = mix(tg.y, c.y, 0.35);
      }
      // Resorte crítico: a = w²(objetivo − x) − 2w·v.
      vx += (wP * wP * (tx - x) - 2 * wP * vx) * dt; x += vx * dt;
      vy += (wP * wP * (ty - y) - 2 * wP * vy) * dt; y += vy * dt;
      vz += (wZ * wZ * (tg.z - z) - 2 * wZ * vz) * dt; z += vz * dt;
      if (i % 4 === 0) out.push({ s, x, y, z, v: Math.hypot(vx, vy) * z + Math.abs(vz) * 900 });
    }
    return { start, step: dt * 4, out };
  }

  function cameraAt(s) {
    const i = clamp((s - track.start) / track.step, 0, track.out.length - 1);
    const a = track.out[Math.floor(i)], b = track.out[Math.ceil(i)], p = i - Math.floor(i);
    const cam = { x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), z: mix(a.z, b.z, p), v: mix(a.v, b.v, p) };
    // La vista no se sale de la ventana cuando hay acercamiento.
    const scale = fit * cam.z;
    const hw = W / 2 / scale, hh = H / 2 / scale;
    const pad = 30 / cam.z;
    if (hw * 2 < scene.w + pad * 2) cam.x = clamp(cam.x, scene.x + hw - pad, scene.x + scene.w - hw + pad);
    else cam.x = scene.x + scene.w / 2;
    if (hh * 2 < scene.h + pad * 2) cam.y = clamp(cam.y, scene.y + hh - pad, scene.y + scene.h - hh + pad);
    else cam.y = scene.y + scene.h / 2;
    return cam;
  }

  // ---- Cuadros de la grabación ----
  function frameIndex(s) {
    const f = rec.frames;
    let lo = 0, hi = f.length - 1;
    if (s <= f[0]) return 0;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }

  async function frame(i) {
    if (!cache.has(i)) {
      cache.set(i, fetch(base + 'frames/' + String(i).padStart(5, '0') + '.jpg').then((r) => r.blob()).then(createImageBitmap));
      if (cache.size > 10) cache.delete(cache.keys().next().value);
    }
    return cache.get(i);
  }

  // ---- Dibujo ----
  function rounded(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

  function drawWindow(g, img) {
    const x = -BEZEL, y = -BAR - BEZEL, w = SW + BEZEL * 2, h = SH + BAR + BEZEL * 2;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.65)';
    g.shadowBlur = 70;
    g.shadowOffsetY = 24;
    rounded(g, x, y, w, h, 30);
    g.fillStyle = '#0c0e0f';
    g.fill();
    g.restore();
    rounded(g, x + 0.5, y + 0.5, w - 1, h - 1, 30);
    g.strokeStyle = 'rgba(255,255,255,.09)';
    g.lineWidth = 1.5;
    g.stroke();
    // Barra del navegador.
    g.save();
    rounded(g, 0, -BAR, SW, BAR + 20, [18, 18, 0, 0]);
    g.fillStyle = '#17191b';
    g.fill();
    [['#ff5f57', 22], ['#febc2e', 44], ['#28c840', 66]].forEach(([c, cx]) => {
      g.beginPath(); g.arc(cx, -BAR / 2, 6.5, 0, Math.PI * 2); g.fillStyle = c; g.fill();
    });
    rounded(g, SW / 2 - 170, -BAR / 2 - 13, 340, 26, 13);
    g.fillStyle = '#232628';
    g.fill();
    g.font = '500 14px ' + sans;
    g.fillStyle = '#9aa29c';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Silkka Sports', SW / 2, -BAR / 2 + 1);
    g.restore();
    // Pantalla grabada con esquinas inferiores redondeadas.
    g.save();
    rounded(g, 0, 0, SW, SH, [0, 0, 18, 18]);
    g.clip();
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, SW, SH);
    g.restore();
  }

  function drawCursor(g, s) {
    const c = cursorAt(s);
    const click = clicks.findLast((e) => e.t <= s && s - e.t < 0.6);
    let press = 1;
    if (click) {
      const p = (s - click.t) / 0.6;
      press = 1 - 0.18 * Math.sin(Math.PI * clamp(p * 2.2));
      g.save();
      g.beginPath();
      g.arc(click.x, click.y, mix(8, 38, ease(p, 0, 1)), 0, Math.PI * 2);
      g.strokeStyle = `rgba(139,251,27,${(1 - p) * 0.9})`;
      g.lineWidth = 3.5;
      g.stroke();
      g.fillStyle = `rgba(139,251,27,${(1 - p) * 0.18})`;
      g.fill();
      g.restore();
    }
    g.save();
    g.translate(c.x, c.y);
    g.scale(press * 1.15, press * 1.15);
    g.shadowColor = 'rgba(0,0,0,.35)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 2;
    const arrow = new Path2D('M0 0 L0 21 L5.2 16.2 L8.8 24.6 L12.6 23 L9.1 14.8 L16 14.8 Z');
    g.fillStyle = '#111';
    g.fill(arrow);
    g.shadowColor = 'transparent';
    g.strokeStyle = '#fff';
    g.lineWidth = 1.6;
    g.lineJoin = 'round';
    g.stroke(arrow);
    g.restore();
  }

  function wordmark(x, y, h, centered = false) {
    const wordWidth = h * 2448 / 366;
    const font = h * 1.12;
    ctx.font = '400 ' + font + 'px "Chakra Petch"';
    ctx.letterSpacing = font * 0.01 + 'px';
    const gap = h * 0.38;
    if (centered) x -= (wordWidth + gap + ctx.measureText('Sports').width) / 2;
    ctx.drawImage(brand.word, x, y - h / 2, wordWidth, h);
    ctx.fillStyle = green;
    ctx.textBaseline = 'middle';
    ctx.fillText('Sports', x + wordWidth + gap, y);
    ctx.letterSpacing = '0px';
  }

  async function drawClip(s, blur, fixed) {
    const img = await frame(frameIndex(s));
    const cam = fixed ?? cameraAt(s);
    const scale = fit * cam.z;
    const g = world.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.setTransform(scale, 0, 0, scale, W / 2 - cam.x * scale, H / 2 - cam.y * scale);
    drawWindow(g, img);
    drawCursor(g, s);
    const motion = clamp((cam.v - 260) / 220, 0, 4.5);
    const amount = Math.max(blur, motion);
    ctx.save();
    if (amount > 0.3) ctx.filter = `blur(${amount.toFixed(2)}px)`;
    ctx.drawImage(world, 0, 0);
    ctx.restore();
  }

  function drawCaption(s, alphaSeg) {
    const cap = captions.findLast((c) => c.t <= s);
    if (!cap) return;
    const a = ease(s, cap.t, cap.t + 0.35) * alphaSeg;
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '600 34px ' + sans;
    const text = cap.text;
    const tw = ctx.measureText(text).width;
    const w = tw + 112, h = 76, x = (W - w) / 2, y = H - 118 + (1 - a) * 16;
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 30;
    rounded(ctx, x, y, w, h, 38);
    ctx.fillStyle = 'rgba(10,13,11,.86)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(139,251,27,.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 42, y + h / 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = green;
    ctx.fill();
    ctx.fillStyle = '#f4f7f2';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 66, y + h / 2 + 1);
    ctx.restore();
  }

  async function drawTitle(t) {
    // Fondo: primer cuadro de la grabación, desenfocado y oscurecido.
    await drawClip(0.2, 26);
    ctx.fillStyle = 'rgba(5,7,8,.62)';
    ctx.fillRect(0, 0, W, H);
    const inA = ease(t, 0, 0.5), outA = 1 - ease(t, TITLE - 0.35, TITLE);
    const a = inA * outA;
    ctx.save();
    ctx.globalAlpha = a;
    window.drawMascot(ctx, brand, 470, 900, 640, t, 'wave', 'idle', ease(t, 0.1, 0.8));
    ctx.font = '700 26px ' + sans;
    ctx.fillStyle = green;
    ctx.textBaseline = 'middle';
    ctx.fillText(`TUTORIAL ${rec.number} DE ${rec.total}`, 760, 430 + (1 - inA) * 20);
    ctx.font = '800 76px ' + sans;
    ctx.fillStyle = '#fff';
    const words = rec.title.split(' ');
    const rows = [];
    let row = '';
    for (const w of words) {
      const next = row ? row + ' ' + w : w;
      if (ctx.measureText(next).width > 760 && row) { rows.push(row); row = w; } else row = next;
    }
    rows.push(row);
    rows.forEach((r, i) => ctx.fillText(r, 756, 520 + i * 90 + (1 - inA) * 26));
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = a;
    wordmark(760, 340, 34);
    ctx.restore();
  }

  function drawEnd(t) {
    const p = ease(t, 0, 0.6);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const h = 88, iconWidth = 166, gap = 42;
    const shift = (iconWidth + gap) / 2;
    ctx.font = '400 ' + h * 1.12 + 'px "Chakra Petch"';
    const width = h * (2448 / 366 + 0.38) + ctx.measureText('Sports').width;
    const x = (W - width) / 2 - gap / 2 + 120;
    const size = iconWidth * mix(0.85, 1, p);
    ctx.save();
    ctx.globalAlpha = ease(t, 0.15, 0.8);
    window.drawMascot(ctx, brand, 330, 1010, 700, t, 'thumbs', 'idle', ease(t, 0.3, 1.1));
    ctx.drawImage(brand.star, x - size / 2, H / 2 - size * 459 / 1044, size, size * 918 / 1044);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = ease(t, 0.5, 1.2);
    wordmark(W / 2 + shift + 120, H / 2, h, true);
    ctx.font = '500 28px ' + sans;
    ctx.fillStyle = '#9aa29c';
    ctx.textAlign = 'center';
    ctx.fillText('Organiza tu liga con Silkka Sports', W / 2 + 120, H / 2 + 118);
    ctx.restore();
  }

  window.loadRecording = async (json, baseUrl) => {
    rec = json;
    base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    SW = rec.viewport.width; SH = rec.viewport.height;
    scene = { x: -BEZEL, y: -BAR - BEZEL, w: SW + BEZEL * 2, h: SH + BAR + BEZEL * 2 };
    fit = Math.min((W - 150) / scene.w, (H - 110) / scene.h);
    moves = rec.events.filter((e) => e.kind === 'move');
    clicks = rec.events.filter((e) => e.kind === 'click');
    captions = rec.events.filter((e) => e.kind === 'caption');
    segments = buildSegments();
    track = buildTrack();
    brand = await loadBrand();
    backdrop = makeBackdrop();
    world = document.createElement('canvas');
    world.width = W; world.height = H;
    await document.fonts.load('600 34px "Plus Jakarta Sans"');
    await document.fonts.load('400 40px "Chakra Petch"');
    await window.renderAt(0);
  };
  window.totalDuration = () => total;

  window.renderAt = async (seconds) => {
    const t = clamp(seconds, 0, total - 1e-6);
    const i = segments.findLastIndex((s) => s.t0 <= t);
    const seg = segments[i];
    const local = t - seg.t0;
    // Desenfoque de corte: sube al final de un tramo y baja al inicio del siguiente.
    const edgeIn = i > 0 ? clamp(1 - local / CUT) : 0;
    const edgeOut = i < segments.length - 1 ? clamp(1 - (seg.d - local) / CUT) : 0;
    const cut = Math.max(edgeIn, edgeOut) ** 1.6 * 22;
    ctx.reset();
    ctx.drawImage(backdrop, 0, 0);
    if (seg.kind === 'clip') {
      const s = seg.s0 + local;
      // Gancho: cámara quieta sobre la acción, con un acercamiento lento.
      const fixed = seg.hook && seg.focus
        ? { x: seg.focus.x + seg.focus.w / 2, y: seg.focus.y + seg.focus.h / 2 + 40, z: mix(1.4, 1.6, ease(local, 0, seg.d)), v: 0 }
        : null;
      await drawClip(s, cut, fixed);
      if (!seg.hook) drawCaption(s, 1 - Math.max(edgeIn, edgeOut));
      if (cut > 1) {
        ctx.fillStyle = `rgba(5,7,8,${(cut / 22) * 0.35})`;
        ctx.fillRect(0, 0, W, H);
      }
    } else if (seg.kind === 'title') await drawTitle(local);
    else {
      const prev = segments[i - 1];
      if (local < 0.6) await drawClip(prev.s1, 22 * ease(local, 0, 0.6));
      drawEnd(local);
    }
  };
})();
