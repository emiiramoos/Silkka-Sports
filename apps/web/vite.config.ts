import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const offlinePreview: Plugin = {
  name: "silkka-offline-preview",
  apply: "build",
  generateBundle() {
    for (const fileName of ["icon.svg", "brand/silkka-icon.svg", "brand/hero-cancha.webp", "brand/hero-cancha-960.webp"]) {
      this.emitFile({
        type: "asset", fileName,
        source: readFileSync(new URL(`./public/${fileName}`, import.meta.url)),
      });
    }
  },
  transformIndexHtml(html) {
    const shellScript = html.match(/<script>([^<]+)<\/script>/)?.[1];
    const shellHash = createHash("sha256").update(shellScript ?? "").digest("base64");
    return html.replace(/^.*rel="manifest".*\n/m, "").replace("<head>", `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; script-src 'self' 'sha256-${shellHash}'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'none'; base-uri 'none'">`);
  },
};

export default defineConfig(({ mode }) => {
  const preview = mode === "preview";
  return {
    plugins: [react(), ...(preview ? [offlinePreview] : [])],
    base: preview ? "./" : "/",
    envPrefix: preview ? "SILKKA_PREVIEW_UNUSED_" : "VITE_",
    define: { "import.meta.env.VITE_PREVIEW": JSON.stringify(preview ? "1" : "0") },
    server: { port: 5173, strictPort: true },
    build: {
      sourcemap: !preview, target: "es2022",
      outDir: preview ? "dist-preview" : "dist",
      copyPublicDir: !preview,
      assetsInlineLimit: preview ? 0 : undefined,
      modulePreload: { polyfill: !preview },
    },
  };
});
