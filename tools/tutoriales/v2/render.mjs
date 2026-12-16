/**
 * Render v2: abre montaje.html en Chromium, pide cada cuadro con renderAt(t) y lo pasa a FFmpeg.
 *   NODE_PATH=$(npm root -g) node tools/tutoriales/v2/render.mjs <id> <salida.mp4> [--from s --to s] [--crf 18]
 * Lee tools/tutoriales/salida/v2/<id>/grabacion.json. Genera también <salida>.jpg (póster).
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createReadStream, existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
const { chromium } = createRequire(import.meta.url)("playwright");

const root = fileURLToPath(new URL("../../../", import.meta.url));
const { positionals, values } = parseArgs({ allowPositionals: true, options: { from: { type: "string", default: "0" }, to: { type: "string" }, crf: { type: "string", default: "18" }, fps: { type: "string", default: "30" } } });
const [id, output] = positionals;
if (!id || !/\.mp4$/i.test(output ?? "")) throw new Error("Uso: render.mjs <id> <salida.mp4> [--from s --to s]");
const fps = Number(values.fps);
const recDir = `tools/tutoriales/salida/v2/${id}/`;
const recording = JSON.parse(await readFile(join(root, recDir, "grabacion.json"), "utf8"));

// Solo se sirve lo necesario: el estudio, la mascota, la marca, las fuentes y los cuadros.
const allowed = ["tools/tutoriales/v2/", "tools/tutoriales/mascota.js", "tools/tutoriales/studio.css", "apps/web/public/brand/", "apps/web/node_modules/@fontsource", recDir + "frames/"];
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  const rel = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^[/\\]+/, "").split(sep).join("/");
  const path = join(root, rel);
  if (rel.includes("..") || !allowed.some((a) => rel.startsWith(a)) || !existsSync(path) || !statSync(path).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": mime[extname(path)] ?? "application/octet-stream" });
  createReadStream(path).pipe(res);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(`${origin}/tools/tutoriales/v2/montaje.html`);
  const duration = await page.evaluate(async ({ recording, base }) => { await window.loadRecording(recording, base); return window.totalDuration(); }, { recording, base: `${origin}/${recDir}` });
  const from = Number(values.from), to = Math.min(Number(values.to ?? Infinity), duration);
  console.log(`${id} · ${from}–${to.toFixed(2)} s de ${duration.toFixed(2)} s`);
  const poster = output.replace(/\.mp4$/i, ".jpg");
  await page.evaluate((t) => window.renderAt(t), 1.2);
  await page.screenshot({ path: poster, type: "jpeg", quality: 92 });
  const count = Math.ceil((to - from) * fps - 1e-8);
  const ffmpeg = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "pipe:0",
    "-an", "-c:v", "libx264", "-crf", values.crf, "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(fps), output], { stdio: ["pipe", "ignore", "inherit"] });
  async function* frames() {
    for (let i = 0; i < count; i++) {
      const t = from + i / fps;
      await page.evaluate((time) => window.renderAt(time), t);
      yield await page.screenshot({ type: "png" });
      if ((i + 1) % (fps * 5) === 0 || i + 1 === count) console.log(`Cuadro ${i + 1}/${count} · t=${t.toFixed(2)} s`);
    }
  }
  const [[code]] = await Promise.all([once(ffmpeg, "close"), pipeline(frames(), ffmpeg.stdin)]);
  if (code !== 0) throw new Error("FFmpeg terminó con " + code);
  console.log(output, poster);
} finally {
  server.close();
  await browser.close();
}
