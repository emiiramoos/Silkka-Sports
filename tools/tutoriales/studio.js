(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = 1920, H = 1080, INTRO = 3, FADE = 0.4, OUTRO = 2.5;
  const green = '#8bfb1b', black = '#050708';
  const sans = '"Plus Jakarta Sans"';
  const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
  const mix = (a, b, p) => a + (b - a) * p;
  // Interpolación cosenoidal con velocidad cero en ambos extremos.
  const ease = (t, start, end) => (1 - Math.cos(Math.PI * clamp((t - start) / (end - start)))) / 2;
  let story, steps, end, brand, backdrop, screen;

  function layer(alpha, draw) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }

  function box(x, y, w, h, r, fill, stroke, line = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = line;
      ctx.stroke();
    }
  }

  function glow(x, y, rx, ry, color) {
    layer(1, () => {
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, color);
      light.addColorStop(1, 'transparent');
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
    });
  }

  function makeBackdrop() {
    // Reflectores, luz rasante y grano fijo. Se pinta y se guarda una sola vez.
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, W, H);
    glow(455, 487, 950, 860, '#234426');
    glow(1880, 5, 880, 720, '#122725');
    for (const side of [-1, 1]) {
      layer(0.48, () => {
        ctx.translate(side < 0 ? 22 : W - 22, 54);
        ctx.rotate(-side * 0.31);
        glow(0, 0, 488, 123, '#71af49');
        for (let i = -8; i <= 8; i++) {
          for (let j = -1; j <= 1; j++) {
            glow(i * 28, j * 20, 19, 16, '#e0ffd5');
          }
        }
      });
    }
    glow(170, 1030, 850, 110, '#355629');
    const pixels = ctx.getImageData(0, 0, W, H);
    let seed = 91;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 29) - 3;
      for (let c = 0; c < 3; c++) pixels.data[i + c] += grain;
    }
    ctx.putImageData(pixels, 0, 0);
    const copy = document.createElement('canvas');
    copy.width = W;
    copy.height = H;
    copy.getContext('2d').drawImage(canvas, 0, 0);
    return copy;
  }

  async function image(url) {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('No se pudo decodificar ' + url);
    }
    return img;
  }

  async function loadBrand() {
    const [icon, word] = await Promise.all(
      ['icon', 'wordmark'].map(name => image('/apps/web/public/brand/silkka-' + name + '.svg'))
    );
    // Máscara del SVG oficial blanco, a resolución suficiente para el cierre.
    const star = document.createElement('canvas');
    star.width = 1044;
    star.height = 918;
    const mask = star.getContext('2d');
    mask.drawImage(icon, 0, 0, star.width, star.height);
    mask.globalCompositeOperation = 'source-in';
    mask.fillStyle = green;
    mask.fillRect(0, 0, star.width, star.height);
    return { star, word };
  }

  function prepareSteps(sb, baseUrl) {
    const { width, height, scale } = sb.viewport;
    if (![width, height, scale].every(n => Number.isFinite(n) && n > 0) ||
        !['desktop', 'phone'].includes(sb.device) || !sb.steps?.length) {
      throw new Error('Revisa viewport, device y steps del storyboard.');
    }
    const origin = new URL(baseUrl, location.href);
    let start = INTRO;
    return sb.steps.map((step, i) => {
      const { target, action, duration, zoom, pose, shot } = step;
      function fail(message) { throw new Error('Paso ' + (i + 1) + ' · ' + message); }
      if (!Number.isFinite(duration) || duration < 1) fail('Duración inválida (recomendado ≥ 2.5 s).');
      if (!shot || !step.caption?.trim()) fail('Falta shot o caption.');
      if (zoom != null && !(Number.isFinite(zoom) && zoom >= 1)) fail('El zoom debe ser ≥ 1.');
      if (pose != null && !['idle', 'wave', 'point', 'thumbs'].includes(pose)) fail('Pose desconocida.');
      if (target && (![target.x, target.y, target.w, target.h].every(Number.isFinite) ||
          target.w <= 0 || target.h <= 0)) fail('Rectángulo target inválido.');
      if (action === 'type' && (typeof step.typed !== 'string' || !target)) fail('Falta target o typed.');
      const url = new URL(shot, origin);
      if (url.origin !== location.origin) fail('Solo se admiten capturas locales.');
      const prepared = {
        ...step, start, index: i, url: url.href,
        pose: pose ?? (i === sb.steps.length - 1 ? 'thumbs' : target ? 'point' : 'idle'),
        zoom: zoom ?? (target ? 1.35 : 1),
      };
      start += duration;
      return prepared;
    });
  }

  window.loadStoryboard = async (sb, baseUrl) => {
    const sequence = prepareSteps(sb, baseUrl);
    const images = new Map();
    for (const step of sequence) {
      if (!images.has(step.url)) images.set(step.url, image(step.url));
    }
    const [logos] = await Promise.all([
      loadBrand(), ...images.values(),
      document.fonts.load('800 100px ' + sans), document.fonts.load('400 64px Anton'),
      document.fonts.load('400 80px "Chakra Petch"'),
    ]);
    await document.fonts.ready;
    const { width, height, scale } = sb.viewport;
    const phone = sb.device === 'phone';
    const k = Math.min(1400 / width, (phone ? 844 : 810) / height);
    screen = { phone, k, w: width * k, h: height * k, x: (W - width * k) / 2, y: (phone ? 462 : 485) - height * k / 2 };
    let lastCursor = { x: width * 0.58, y: height * 0.72 };
    for (const step of sequence) {
      step.img = await images.get(step.url);
      if (Math.abs(step.img.naturalWidth - width * scale) > 1 || step.img.naturalHeight < height * scale - 1) {
        throw new Error('Paso ' + (step.index + 1) + ' · Se esperaba ' + width * scale +
          ' × al menos ' + height * scale + ' px en ' + step.shot);
      }
      const prev = sequence[step.index - 1];
      step.same = prev?.url === step.url;
      step.scrollStart = step.same ? prev.scrollEnd : 0;
      step.scrollEnd = step.action === 'scroll' ? Math.max(0, step.img.naturalHeight / scale - height) : step.scrollStart;
      step.from = lastCursor;
      if (step.target) lastCursor = center(step.target);
    }
    story = sb;
    brand = logos;
    steps = sequence;
    const last = steps.at(-1);
    end = last.start + last.duration;
    backdrop ??= makeBackdrop();
    await window.renderAt(0);
  };
  window.totalDuration = () => end + OUTRO;

  // Ajusta los cortes por palabras al ancho de la composición, incluidos títulos largos.
  function lines(text, width, maxSize, minSize, count, weight) {
    const words = text.trim().split(/\s+/);
    for (let size = maxSize; size >= minSize; size -= 2) {
      ctx.font = weight + ' ' + size + 'px ' + sans;
      const rows = [];
      let row = '';
      for (const word of words) {
        const next = row ? row + ' ' + word : word;
        if (row && ctx.measureText(next).width > width) {
          rows.push(row);
          row = word;
        } else row = next;
      }
      rows.push(row);
      if (rows.length <= count && rows.every(s => ctx.measureText(s).width <= width)) return { rows, size };
    }
    throw new Error('Acorta el texto para que se pueda leer en HD «' + text + '».');
  }

  function wordmark(x, y, h, centered = false) {
    // Mismas proporciones de .sk-brand en packages/ui/src/{tokens,components}.css.
    const wordWidth = h * 2448 / 366;
    const font = h * 1.12;
    ctx.font = '400 ' + font + 'px "Chakra Petch"';
    ctx.letterSpacing = font * 0.01 + 'px';
    const gap = h * 0.38;
    if (centered) x -= (wordWidth + gap + ctx.measureText('Sports').width) / 2;
    ctx.drawImage(brand.word, x, y - h / 2, wordWidth, h);
    ctx.fillStyle = green;
    ctx.fillText('Sports', x + wordWidth + gap, y);
    ctx.letterSpacing = '0px';
  }

  function cover(t) {
    const enter = ease(t, 0, 0.72);
    const x = mix(315, 436, enter);
    glow(430, 470, 488, 615, '#598b36');
    glow(430, 939, 525, 85, '#699b42');
    glow(x, 942, 223, 26, '#000');
    layer(enter, () => window.drawMascot(ctx, brand, x, 944, 806, t, 'wave', 'idle', ease(t, 0.28, 0.95)));
    const left = 814;
    wordmark(left, 168, 30);
    const p = ease(t, 0, 0.48);
    layer(p, () => {
      ctx.translate(left, 18 * (1 - p));
      ctx.fillStyle = green;
      ctx.font = '700 32px ' + sans;
      ctx.fillText('Tutorial ' + story.number + ' de ' + story.total, 0, 316);
      const { rows, size } = lines(story.title, 988, 100, 54, 3, 800);
      ctx.fillStyle = '#fff';
      rows.forEach((row, i) => ctx.fillText(row, -4, 387 + size * (0.5 + 1.14 * i)));
      layer(ease(t, 0.12, 0.56), () => {
        const sub = lines(story.subtitle, 988, 42, 32, 2, 500);
        ctx.fillStyle = '#d6ded9';
        sub.rows.forEach((row, i) => ctx.fillText(row, 0, 451 + rows.length * size * 1.14 + i * 54));
      });
    });
  }

  function frame() {
    const { w, h, phone } = screen;
    const pad = phone ? 12 : 4, top = phone ? pad : 44;
    const r = phone ? 49 : 21;
    layer(1, () => {
      ctx.shadowColor = '#000b';
      ctx.shadowBlur = 45;
      ctx.shadowOffsetY = 18;
      box(-pad, -top, w + pad * 2, h + pad + top, r, '#101414', '#738077', 2);
    });
    if (phone) {
      box(w + pad, 154, 4, 86, 2, '#6b766e');
      box(-pad - 4, 106, 4, 54, 2, '#6b766e');
      box(-pad - 4, 174, 4, 54, 2, '#6b766e');
    } else {
      for (let i = 0; i < 3; i++) box(19 + 21 * i, -27, 11, 11, 6, '#808b84');
      box(w / 2 - 138, -34, 276, 25, 12, '#222927');
      ctx.font = '600 15px ' + sans;
      ctx.fillStyle = '#d9e1dc';
      ctx.textAlign = 'center';
      ctx.fillText('Silkka Sports', w / 2, -22);
      ctx.textAlign = 'left';
    }
  }

  function center({ x, y, w, h }) {
    return { x: x + w / 2, y: y + h / 2 };
  }

  const neutral = { z: 1, x: 0, y: 0 };
  function focus(step) {
    const { width, height } = story.viewport;
    const { x, y } = step.target ? center(step.target) : { x: width / 2, y: height / 2 };
    const z = step.zoom;
    // Centrar hasta donde los bordes de la imagen lo permitan.
    return {
      z,
      x: clamp(width / 2 - z * x, width * (1 - z), 0),
      y: clamp(height / 2 - z * y, height * (1 - z), 0),
    };
  }

  function timing(step, t) {
    const { duration: d, index } = step;
    const start = step.same ? 0 : FADE;
    const arrival = start + Math.min(0.95, (d - start) * 0.34);
    const click = arrival + 0.06;
    const travel = ease(t, start, arrival);
    const prev = step.same ? focus(steps[index - 1]) : neutral;
    const next = focus(step);
    const reset = steps[index + 1] && !steps[index + 1].same;
    const back = reset ? ease(t, d - Math.min(0.68, d * 0.23), d) : 0;
    const camera = key => mix(mix(prev[key], next[key], travel), neutral[key], back);
    const scroll = mix(step.scrollStart, step.scrollEnd, ease(t, start, d - 0.24));
    return { z: camera('z'), x: camera('x'), y: camera('y'), scroll, travel, click };
  }

  function type(step, ratio) {
    const { x, y, w, h } = step.target;
    box(x, y, w, h, Math.min(9, h / 4), 'white', '#549b17', 2);
    ctx.clip();
    const chars = Array.from(step.typed);
    const text = chars.slice(0, Math.floor(ratio * chars.length)).join('');
    const size = clamp(h * 0.46, 14, 28);
    ctx.font = '600 ' + size + 'px ' + sans;
    const length = ctx.measureText(text).width;
    const left = x + Math.min(10, w - 12 - length);
    ctx.fillStyle = '#101712';
    ctx.fillText(text, left, y + h / 2);
    ctx.fillRect(left + length + 2, y + (h - size) / 2, 1.6, size);
  }

  function shot(step, t, camera) {
    const { k } = screen;
    const { scale } = story.viewport;
    ctx.scale(k, k);
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.z, camera.z);
    ctx.drawImage(step.img, 0, -camera.scroll, step.img.naturalWidth / scale, step.img.naturalHeight / scale);
    if (step.action === 'type' && t >= camera.click) {
      const span = Math.min(0.12 * Array.from(step.typed).length + 0.12, (step.duration - camera.click) * 0.66);
      layer(ease(t, camera.click, camera.click + 0.12), () => type(step, clamp((t - camera.click) / span)));
    }
  }

  function pointer(x, y, press) {
    ctx.translate(x, y);
    ctx.scale(1 - press * 0.16, 1 - press * 0.16);
    if (screen.phone) {
      box(-19, -19, 38, 38, 19, '#fff9', '#081108bc', 5);
      box(-18, -18, 36, 36, 18, null, '#fff', 2);
    } else {
      const arrow = new Path2D('M0 0 L3 37 L12 28 L21 45 L29 41 L20 24 L34 23Z');
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0c110e';
      ctx.fillStyle = 'white';
      ctx.fill(arrow);
      ctx.stroke(arrow);
    }
  }

  function interaction(step, t, cam) {
    const { target, action, from, index } = step;
    const prev = steps[index - 1];
    const { k } = screen;
    const dest = target ? center(target) : from;
    const s = k * cam.z;
    const elapsed = t - cam.click;
    const click = action === 'click' && target;
    if (click && elapsed >= 0) {
      const x = k * cam.x + target.x * s - 5, y = k * cam.y + target.y * s - 5;
      const w = target.w * s + 10, h = target.h * s + 10;
      const opacity = ease(elapsed, 0, 0.14) * (1 - ease(t, step.duration - 0.52, step.duration));
      layer(opacity, () => {
        box(x, y, w, h, 13, null, '#0b2209ac', 8);
        box(x, y, w, h, 13, null, green, 4);
      });
      const wave = ease(elapsed, 0, 0.64);
      layer(1 - wave, () => {
        const r = mix(9, 76, wave);
        box(x + w / 2 - r, y + h / 2 - r, r * 2, r * 2, r, '#8bfb1b33', green, 5);
      });
    }
    const showPrev = prev?.target && prev.action !== 'type';
    let alpha = mix(showPrev ? 1 : 0, target ? 1 : 0, ease(t, 0, 0.28));
    if (action === 'type') alpha *= 1 - ease(elapsed, 0, 0.18);
    layer(alpha, () => {
      const p = cam.travel;
      const arc = Math.min(64, Math.hypot(dest.x - from.x, dest.y - from.y) * 0.15);
      const bend = (from.y + dest.y < story.viewport.height ? 1 : -1) * arc * 4 * p * (1 - p);
      const x = mix(from.x, dest.x, p), y = mix(from.y, dest.y, p) + bend;
      const press = click ? ease(elapsed, -0.06, 0.04) - ease(elapsed, 0.04, 0.19) : 0;
      pointer(k * cam.x + s * x, k * cam.y + s * y, press);
    });
  }

  function caption(step) {
    const { rows, size } = lines(step.caption, 1370, 44, 32, 2, 700);
    ctx.fillStyle = '#fff';
    rows.forEach((row, i) => ctx.fillText(row, 388, 981 + (i - (rows.length - 1) / 2) * size * 1.22));
    ctx.fillStyle = green;
    ctx.font = '400 68px Anton';
    ctx.textAlign = 'center';
    ctx.fillText(String(step.index + 1).padStart(2, '0'), 280, 981);
  }

  function tutorial(step, t, absolute) {
    const prev = steps[step.index - 1];
    const cam = timing(step, t);
    const dissolve = ease(t, 0, FADE);
    layer(1, () => {
      const { x, y, w, h, phone } = screen;
      ctx.translate(x, y);
      frame();
      box(0, 0, w, h, phone ? 38 : [0, 0, 17, 17], '#fff');
      ctx.clip();
      if (prev && !step.same && t < FADE) {
        layer(1, () => shot(prev, prev.duration, timing(prev, prev.duration)));
      }
      layer(!prev || step.same ? 1 : dissolve, () => shot(step, t, cam));
      interaction(step, t, cam);
    });
    box(202, 911, 1620, 141, 30, '#070b0bef', '#374237', 2);
    box(343, 943, 2, 77, 1, '#455047');
    if (prev) layer(1 - ease(t, 0, 0.17), () => caption(prev));
    layer(prev ? ease(t, 0.17, FADE) : 1, () => caption(step));
    glow(125, 860, 184, 254, '#46742c');
    glow(125, 1052, 113, 13, '#000');
    window.drawMascot(ctx, brand, 123, 1054, 303, absolute, step.pose, prev?.pose ?? 'idle', dissolve);
  }

  function closing(t) {
    const p = ease(t, 0, 0.5);
    layer(p, () => {
      ctx.fillStyle = black;
      ctx.fillRect(0, 0, W, H);
    });
    const h = 88, iconWidth = 166, gap = 42;
    const shift = (iconWidth + gap) / 2;
    ctx.font = '400 ' + h * 1.12 + 'px "Chakra Petch"';
    ctx.letterSpacing = h * 1.12 * 0.01 + 'px';
    const width = h * (2448 / 366 + 0.38) + ctx.measureText('Sports').width;
    const x = (W - width) / 2 - gap / 2;
    const size = iconWidth * mix(0.85, 1, p);
    layer(p, () => ctx.drawImage(brand.star, x - size / 2, H / 2 - size * 459 / 1044, size, size * 918 / 1044));
    layer(ease(t, 0.5, 1.2), () => wordmark(W / 2 + shift, H / 2, h, true));
  }

  window.renderAt = async seconds => {
    if (!steps || !Number.isFinite(seconds)) throw new Error('Carga el storyboard y usa un tiempo en segundos.');
    const t = clamp(seconds, 0, end + OUTRO);
    // El canvas es síncrono. Todos los recursos ya están decodificados al terminar loadStoryboard.
    ctx.reset();
    ctx.textBaseline = 'middle';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(backdrop, 0, 0);
    if (t < INTRO) {
      layer(1 - ease(t, INTRO - 0.22, INTRO), () => cover(t));
      return;
    }
    if (t < end + 0.5) {
      const at = Math.min(t, end);
      const step = steps.findLast(s => s.start <= at);
      layer(ease(t, INTRO, INTRO + FADE), () => tutorial(step, at - step.start, at));
    }
    if (t >= end) closing(t - end);
  };
})();
