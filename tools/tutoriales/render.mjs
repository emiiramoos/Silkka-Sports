import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const studio = 'tools/tutoriales/';
const usage = 'node tools/tutoriales/render.mjs <storyboard.json> <salida.mp4> [--fps 30] [--from s --to s]';
const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};

function options() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      fps: { type: 'string', default: '30' }, from: { type: 'string', default: '0' },
      to: { type: 'string' }, help: { type: 'boolean' },
    },
  });
  if (values.help) return;
  const [input, output] = positionals;
  if (positionals.length !== 2 || !/\.mp4$/i.test(output)) throw new Error(usage);
  const fps = Number(values.fps), from = Number(values.from), to = Number(values.to ?? Infinity);
  if (!Number.isInteger(fps) || fps < 1 || !Number.isFinite(from) || from < 0 || !(to > from)) {
    throw new Error('Se requiere fps entero positivo y 0 ≤ from < to.');
  }
  return { input: resolve(input), output: resolve(output), fps, from, to };
}

// Solo se exponen el estudio, sus fuentes y los recursos del guion, nunca el repo entero.
async function localServer(sb, input) {
  const files = new Map();
  const base = pathToFileURL(input);
  const web = 'apps/web/';
  const assets = [
    ...['estudio.html', 'estudio.css', 'estudio.js'].map(name => studio + name),
    ...['icon', 'wordmark'].map(name => web + 'public/brand/silkka-' + name + '.svg'),
    ...Array.from((await readFile(join(root, studio, 'estudio.css'), 'utf8')).matchAll(/url\("\/([^"]+)"\)/g), m => m[1]),
    ...[sb.cover, 'golazo'].map(name => web + 'public/media/' + name + '.webp'),
  ];
  const inside = path => {
    const rel = relative(root, path);
    if (rel === '..' || rel.startsWith('..' + sep)) throw new Error('Ruta fuera del repo · ' + path);
    return '/' + rel.split(sep).join('/');
  };
  const basePath = inside(input).split('/').map(encodeURIComponent).join('/');
  for (const step of sb.steps) {
    if (!step.shot || /^(?:[a-z]+:|[/\\])/i.test(step.shot)) throw new Error('shot debe ser relativo al JSON.');
    for (const shot of [step.shot, step.after]) {
      if (!shot) continue;
      const file = fileURLToPath(new URL(shot, base));
      if (!/\.(png|webp|jpe?g)$/i.test(file)) throw new Error('Captura inválida · ' + shot);
      assets.push(file);
    }
  }
  for (const asset of new Set(assets)) {
    const path = resolve(root, asset);
    inside(await realpath(path)); // También se comprueban los enlaces de pnpm.
    if (!(await stat(path)).isFile()) throw new Error('No es archivo · ' + path);
    files.set(inside(path), path);
  }
  const server = createServer((req, res) => {
    let path;
    try {
      path = files.get(decodeURIComponent(req.url.split('?')[0]));
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (!path || req.method !== 'GET') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime[extname(path).toLowerCase()],
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
    });
    createReadStream(path).on('error', err => res.destroy(err)).pipe(res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { server, baseUrl: origin + basePath, pageUrl: origin + '/' + studio + 'estudio.html' };
}

async function encode(page, file, from, to, fps) {
  // Intervalo semiabierto. Calcular cada t desde su índice evita acumular redondeos.
  const count = Math.ceil((to - from) * fps - 1e-8);
  const rate = String(fps);
  const ffmpeg = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', rate, '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-tune', 'animation', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-r', rate, file,
  ], { stdio: ['pipe', 'ignore', 'inherit'] });

  async function* frames() {
    for (let i = 0; i < count; i++) {
      const t = from + i / fps;
      await page.evaluate(time => window.renderAt(time), t);
      yield await page.screenshot({ type: 'jpeg', quality: 96, scale: 'css' });
      if ((i + 1) % (fps * 10) === 0 || i + 1 === count) {
        console.log(`Cuadro ${i + 1}/${count} · ${Math.floor((i + 1) / count * 100)} % · t=${t.toFixed(2)} s`);
      }
    }
  }
  try {
    // pipeline limita la cola de PNG según el ritmo al que consume FFmpeg.
    const [[code, signal]] = await Promise.all([once(ffmpeg, 'close'), pipeline(frames(), ffmpeg.stdin)]);
    if (code !== 0) throw new Error('FFmpeg terminó con ' + (signal ?? code));
  } catch (error) {
    ffmpeg.kill();
    throw error;
  }
}

async function main() {
  const args = options();
  if (!args) return console.log(usage);
  const { input, output, fps, from } = args;
  const sb = JSON.parse(await readFile(input, 'utf8'));
  const { chromium } = require('playwright');
  const { server, baseUrl, pageUrl } = await localServer(sb, input);
  let browser, temp;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    page.on('pageerror', error => console.error(error.message));
    await page.goto(pageUrl);
    const duration = await page.evaluate(async ({ sb, baseUrl }) => {
      await window.loadStoryboard(sb, baseUrl);
      return window.totalDuration();
    }, { sb, baseUrl });
    const to = Math.min(args.to, duration);
    if (from >= to) throw new Error('El recorte comienza después del final (' + duration + ' s).');
    console.log(`${sb.id} · ${from}–${to} s de ${duration} s · ${fps} fps`);
    await mkdir(dirname(output), { recursive: true });
    temp = await mkdtemp(join(dirname(output), '.silkka-'));
    const poster = output.replace(/\.mp4$/i, '.jpg');
    const still = from <= 2.8 && to > 2.8 ? 2.8 : (from + to) / 2;
    await page.evaluate(t => window.renderAt(t), still);
    await page.screenshot({ path: join(temp, 'poster.jpg'), type: 'jpeg', quality: 95 });
    await encode(page, join(temp, 'video.mp4'), from, to, fps);
    await rename(join(temp, 'video.mp4'), output);
    await rename(join(temp, 'poster.jpg'), poster);
    console.log(output, poster);
  } finally {
    server.close();
    await browser?.close();
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
