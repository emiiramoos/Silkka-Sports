/**
 * Escena de los tutoriales. Dibuja cualquier instante `t` siempre igual, a partir de las capturas reales del panel.
 * Portada → pantalla real a la derecha con foco, cursor y tecleo; partes del tutorial a la izquierda → cierre con el logo.
 * Expone loadStoryboard(sb, baseUrl), totalDuration() y renderAt(t).
 */
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = 1920, H = 1080, INTRO = 3.8, OUTRO = 3, FADE = .35;
  const volt = '#8bfb1b', night = '#070a07', muted = '#aeb5ab';
  const sans = '"Plus Jakarta Sans"';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, p) => a + (b - a) * p;
  const prog = (t, from, to) => clamp((t - from) / (to - from));
  const inOut = (p) => p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
  const out = (p) => 1 - (1 - p) ** 4;
  let sb, steps, chapters, end, art, screen;

  const layer = (alpha, draw) => { if (alpha > 0) { ctx.save(); ctx.globalAlpha *= alpha; draw(); ctx.restore(); } };
  const rect = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  const font = (size, weight = 400, family = 'Anton') => { ctx.font = `${weight} ${size}px ${family}`; };
  async function image(url) { const img = new Image(); img.src = url; try { await img.decode(); } catch { throw new Error('No se pudo abrir ' + url); } return img; }

  function rows(text, width) {
    const list = []; let row = '';
    for (const word of text.trim().split(/\s+/)) {
      const next = row ? row + ' ' + word : word;
      if (row && ctx.measureText(next).width > width) { list.push(row); row = word; } else row = next;
    }
    return [...list, row];
  }
  /** Escribe en el tamaño más grande que quepa. Devuelve el alto usado. */
  function text(value, x, y, { width, max, min = 24, count = 2, weight = 700, family = sans, line = 1.22, color = '#fff', middle = false }) {
    for (let size = max; size >= min; size -= 2) {
      font(size, weight, family);
      const list = rows(value, width);
      if (list.length > count || list.some((r) => ctx.measureText(r).width > width)) continue;
      ctx.fillStyle = color;
      ctx.textBaseline = 'alphabetic';
      const top = middle ? y - list.length * size * line / 2 : y;
      list.forEach((r, i) => ctx.fillText(r, x, top + size * line * i + size * (line + .72) / 2));
      return list.length * size * line;
    }
    throw new Error('No cabe el texto «' + value + '»');
  }
  /** Mismo tablero de puntos que LedBoard en el sitio. */
  function led(value, x, y, size) {
    font(size);
    const w = Math.ceil(ctx.measureText(value).width) + 4, h = Math.ceil(size * 1.3), dot = Math.max(3, size * .05);
    const tmp = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = tmp.getContext('2d');
    c.fillStyle = '#000';
    for (let i = dot / 2; i < w; i += dot) for (let j = dot / 2; j < h; j += dot) { c.beginPath(); c.arc(i, j, dot * (size < 100 ? .53 : .46), 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-in'; c.fillStyle = volt; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'destination-in'; c.font = ctx.font; c.textBaseline = 'alphabetic'; c.fillText(value, 0, size * 1.08);
    ctx.drawImage(tmp, x, y);
    return w;
  }
  function brand(x, y, h, centered) {
    const w = h * 2448 / 366, size = h * 1.12;
    font(size, 400, '"Chakra Petch"');
    if (centered) x -= (w + h * .38 + ctx.measureText('Sports').width) / 2;
    ctx.drawImage(art.word, x, y - h / 2, w, h);
    ctx.fillStyle = volt; ctx.textBaseline = 'middle'; ctx.fillText('Sports', x + w + h * .38, y);
  }

  window.loadStoryboard = async (story, baseUrl) => {
    sb = story;
    const phone = sb.device === 'phone';
    const { width, height } = sb.viewport;
    const k = phone ? 1000 / height : 1440 / width;
    screen = phone ? { x: 520, y: 40, w: width * k, h: height * k, k, r: 52 } : { x: 436, y: 40, w: width * k, h: height * k, k, r: 18 };
    const cache = new Map();
    const load = (file) => { if (!cache.has(file)) cache.set(file, image(new URL(file, new URL(baseUrl, location.href)).href)); return cache.get(file); };
    let at = INTRO, cursor = { x: width * .55, y: height * .6 };
    steps = [];
    for (const [i, raw] of sb.steps.entries()) {
      const s = { ...raw, i, start: at, end: at + raw.duration, img: await load(raw.shot), after: raw.after && await load(raw.after), from: cursor };
      if (s.target) { s.point = aim(s.target); if (s.action !== 'none') cursor = s.point; }
      s.view = view(s);
      steps.push(s);
      at = s.end;
    }
    end = at;
    chapters = [];
    for (const s of steps) {
      if (chapters.at(-1)?.name !== s.chapter) chapters.push({ name: s.chapter, start: s.start });
      chapters.at(-1).end = s.end;
    }
    const A = '/apps/web/public/';
    const [word, icon, cover, close] = await Promise.all([image(A + 'brand/silkka-wordmark.svg'), image(A + 'brand/silkka-icon.svg'), image(A + `media/${sb.cover}.webp`), image(A + 'media/golazo.webp')]);
    art = { word, icon, cover, close };
    await Promise.all([document.fonts.load(`800 40px ${sans}`), document.fonts.load('40px Anton'), document.fonts.load('40px "Chakra Petch"')]);
    await document.fonts.ready;
    window.renderAt(0);
  };
  window.totalDuration = () => end + OUTRO;

  /** Dónde toca el cursor: hacia la esquina, para no tapar el texto del botón. */
  function aim({ x, y, w, h }) {
    return w < 70 ? { x: x + w * .62, y: y + h * .66 } : { x: x + w - Math.min(w * .16, 46), y: y + Math.min(h * .66, h - 8) };
  }

  /** Encuadre de un paso: centro y acercamiento, sin salirse de la captura. */
  function view(s) {
    const { width, height } = sb.viewport;
    if (!s.target || sb.device === 'phone') return { x: width / 2, y: height / 2, z: 1 };
    const { x, y, w, h } = s.target;
    const z = clamp(s.zoom ?? Math.min(1.45, width * .62 / w, height * .62 / h), 1, 2);
    return { x: clamp(x + w / 2, width / 2 / z, width - width / 2 / z), y: clamp(y + h / 2, height / 2 / z, height - height / 2 / z), z };
  }

  // Ritmo de cada paso, en segundos desde que empieza.
  const MOVE = 1.05;                                              // la cámara llega
  const HIT = 1.55;                                               // clic
  const typing = (s) => clamp(s.typed.length * .055, .6, 2.2);

  function drawScreen(s, t) {
    const local = t - s.start, prev = steps[s.i - 1];
    const p = inOut(prog(local, 0, MOVE)), from = prev?.view ?? { ...s.view, z: 1, x: sb.viewport.width / 2, y: sb.viewport.height / 2 };
    const cam = { x: mix(from.x, s.view.x, p), y: mix(from.y, s.view.y, p), z: mix(from.z, s.view.z, p) };
    const { x, y, w, h, k, r } = screen, q = k * cam.z;
    ctx.save();
    ctx.shadowColor = '#000'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 24; ctx.fillStyle = '#f2f3f5'; rect(x, y, w, h, r); ctx.fill();
    ctx.shadowColor = 'transparent';
    rect(x, y, w, h, r); ctx.clip();
    ctx.translate(x + w / 2, y + h / 2); ctx.scale(q, q); ctx.translate(-cam.x, -cam.y);
    const shot = (img) => ctx.drawImage(img, 0, 0, sb.viewport.width, sb.viewport.height);
    const same = prev && (prev.after ?? prev.img) === s.img;
    if (prev && !same && local < FADE) shot(prev.after ?? prev.img);
    layer(prev && !same ? prog(local, 0, FADE) : 1, () => shot(s.img));
    const T = s.target;
    if (s.action === 'type') {
      // El texto escrito es el de la captura real: se descubre de izquierda a derecha.
      const f = prog(local, HIT + .15, HIT + .15 + typing(s));
      if (f > 0) { ctx.save(); ctx.beginPath(); ctx.rect(T.x, T.y, f < 1 ? 14 + Math.min(T.w - 14, s.typed.length * 9 + 12) * f : T.w, T.h); ctx.clip(); shot(s.after); ctx.restore(); }
      layer(prog(local, HIT + .3 + typing(s), HIT + .55 + typing(s)), () => shot(s.after));
    } else if (s.after && s.action !== 'none') layer(prog(local, HIT + .1, HIT + .35), () => shot(s.after));
    const moved = s.targetAfter && local > HIT + (s.action === 'type' ? .55 + typing(s) : .35);
    if (T) {
      const T = moved ? s.targetAfter : s.target;
      const on = prog(local, MOVE - .25, MOVE + .15) * (1 - prog(local, s.duration - .25, s.duration - .02)), pad = s.action === 'none' ? 6 : 5;
      const radius = Math.min(18, (T.h + pad * 2) / 2);
      if (s.action === 'none') layer(on * .5, () => { ctx.beginPath(); ctx.rect(-20, -20, sb.viewport.width + 40, sb.viewport.height + 40); ctx.roundRect(T.x - pad, T.y - pad, T.w + pad * 2, T.h + pad * 2, radius); ctx.fillStyle = '#050805'; ctx.fill('evenodd'); });
      layer(on, () => { ctx.lineWidth = 3.5; ctx.strokeStyle = '#101510'; rect(T.x - pad - 2, T.y - pad - 2, T.w + pad * 2 + 4, T.h + pad * 2 + 4, radius + 2); ctx.stroke(); ctx.strokeStyle = volt; rect(T.x - pad, T.y - pad, T.w + pad * 2, T.h + pad * 2, radius); ctx.stroke(); });
    }
    if (s.action !== 'none' || steps.slice(0, s.i).some((v) => v.action !== 'none')) drawCursor(s, local, q);
    ctx.restore();
    ctx.lineWidth = sb.device === 'phone' ? 9 : 1.5; ctx.strokeStyle = sb.device === 'phone' ? '#000' : '#ffffff40'; rect(x, y, w, h, r); ctx.stroke();
    if (sb.device === 'phone') { ctx.lineWidth = 2; ctx.strokeStyle = '#8b9088'; rect(x - 5, y - 5, w + 10, h + 10, r + 5); ctx.stroke(); }
  }

  function drawCursor(s, local, q) {
    const act = s.action !== 'none', to = act ? s.point : s.from, p = inOut(prog(local, .35, HIT - .15));
    const dx = to.x - s.from.x, dy = to.y - s.from.y, bend = Math.sin(Math.PI * p) * Math.min(50, Math.hypot(dx, dy) * .1), len = Math.hypot(dx, dy) || 1;
    const x = s.from.x + dx * p - dy / len * bend, y = s.from.y + dy * p + dx / len * bend;
    const hit = act ? prog(local, HIT, HIT + .55) : 0;
    if (hit > 0 && hit < 1) layer(1 - hit, () => { ctx.beginPath(); ctx.arc(x, y, (8 + 34 * out(hit)) * 1.2 / Math.max(1, q / 1.4), 0, 7); ctx.fillStyle = '#8bfb1b66'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = volt; ctx.stroke(); });
    const press = act ? 1 - .16 * Math.sin(Math.PI * prog(local, HIT - .1, HIT + .18)) : 1;
    layer(act ? 1 : 1 - prog(local, .2, .5), () => {
      ctx.translate(x, y); ctx.scale(press * 1.75 / q, press * 1.75 / q);
      if (sb.device === 'phone') { ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fillStyle = "#10151033"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); return; }
      ctx.shadowColor = '#0007'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
      ctx.beginPath(); for (const [a, b] of [[0, 0], [0, 22], [5.4, 17], [9.3, 25.6], [13.2, 23.9], [9.4, 15.6], [16.4, 15.2]]) ctx.lineTo(a, b); ctx.closePath();
      ctx.fillStyle = '#0c100c'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 1.8; ctx.strokeStyle = '#fff'; ctx.stroke();
    });
  }

  function drawRail(t) {
    brand(52, 74, 21);
    let y = 138;
    y += led(`${sb.number}/${sb.total}`, 52, y, 66) && 96;
    y += text(sb.title.toUpperCase(), 52, y, { width: 340, max: 44, min: 34, count: 4, weight: 400, family: 'Anton', line: 1.16 }) + 46;
    chapters.forEach((c, i) => {
      const now = t >= c.start && t < c.end, done = t >= c.end;
      font(27, now ? 750 : 550, sans);
      const list = rows(c.name, 268), h = list.length * 34;
      ctx.fillStyle = now ? '#fff' : done ? '#dfe4dc' : '#868d83';
      ctx.textBaseline = 'alphabetic';
      list.forEach((r, j) => ctx.fillText(r, 104, y + 26 + j * 34));
      if (done) { ctx.strokeStyle = volt; ctx.lineWidth = 4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(54, y + 17); ctx.lineTo(62, y + 25); ctx.lineTo(77, y + 8); ctx.stroke(); }
      else { font(27); ctx.fillStyle = now ? volt : '#868d83'; ctx.fillText(String(i + 1), 58, y + 27); }
      if (now) { ctx.fillStyle = '#ffffff2b'; rect(104, y + h + 10, 268, 4, 2); ctx.fill(); ctx.fillStyle = volt; rect(104, y + h + 10, Math.max(4, 268 * prog(t, c.start, c.end)), 4, 2); ctx.fill(); }
      y += h + 34;
    });
  }

  function drawCaption(s, t) {
    const local = t - s.start, a = Math.min(prog(local, .12, .4), 1), up = 12 * (1 - out(a));
    layer(a, () => {
      const n = String(s.i + 1).padStart(2, '0');
      if (sb.device === 'phone') { led(n, 1072, 340 + up, 92); text(s.caption, 1072, 480 + up, { width: 760, max: 58, min: 42, count: 6, weight: 700, line: 1.24 }); }
      else { const w = led(n, 438, 970 + up, 62); text(s.caption, 438 + w + 30, 1012 + up, { width: 1440 - w - 30, max: 46, min: 32, count: 2, line: 1.2, middle: true }); }
    });
  }

  function photo(img, z, shade) {
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight) * z, w = img.naturalWidth * k, h = img.naturalHeight * k;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    for (const [at, c] of shade) g.addColorStop(at, c);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function cover(t) {
    photo(art.cover, 1.06 - .04 * out(prog(t, 0, INTRO)), [[0, '#050805f5'], [.5, '#050805c9'], [1, '#05080559']]);
    brand(120, 118, 34);
    const line = (from, draw) => { const p = out(prog(t, from, from + .55)); layer(p, () => { ctx.translate(0, 26 * (1 - p)); draw(); }); };
    line(.05, () => led(`TUTORIAL ${sb.number} DE ${sb.total}`, 118, 236, 62));
    let h = 0;
    line(.18, () => { h = text(sb.title.toUpperCase(), 118, 338, { width: 1240, max: 138, min: 90, count: 3, weight: 400, family: 'Anton', line: 1.13 }); });
    line(.5, () => { text(chapters.map((c) => c.name).join('  ·  '), 120, 338 + h + 34, { width: 1240, max: 34, min: 28, count: 3, weight: 600, color: '#e4e8e1', line: 1.45 }); });
    line(.7, () => { font(24, 550, sans); ctx.fillStyle = muted; ctx.textBaseline = 'alphabetic'; ctx.fillText(`${sb.subtitle} · Datos ficticios`, 120, 982); });
  }
  function closing(t) {
    photo(art.close, 1.02 + .02 * prog(t, 0, OUTRO), [[0, '#050805b8'], [1, '#050805b8']]);
    const p = out(prog(t, .1, .7));
    layer(p, () => { const w = 150 * mix(.9, 1, p); ctx.drawImage(art.icon, (W - w) / 2, 330 - w * .44, w, w * 918 / 1044); });
    layer(out(prog(t, .3, .9)), () => brand(W / 2, 510, 66, true));
    layer(prog(t, .6, 1.1), () => { ctx.textAlign = 'center'; font(46, 700, sans); ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic'; ctx.fillText(sb.next ? `Sigue: ${sb.next}` : 'Arma tu torneo en silkkasports.com', W / 2, 660); ctx.textAlign = 'start'; });
  }

  window.renderAt = (t) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    ctx.fillStyle = night; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingQuality = 'high';
    if (t < INTRO) cover(t);
    if (t >= INTRO - .4 && t < end + .3) layer(prog(t, INTRO - .4, INTRO), () => {
      ctx.fillStyle = night; ctx.fillRect(0, 0, W, H);
      const at = clamp(t, INTRO, end - .001), s = steps.find((v) => at < v.end);
      drawRail(at); drawScreen(s, at); drawCaption(s, at);
    });
    if (t >= end) layer(prog(t, end, end + .3), () => closing(t - end));
  };
})();
