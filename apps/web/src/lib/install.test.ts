import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { cameFromPlay, installPlatform, IOS_AGENT, PLAY_PACKAGE } from "./install.ts";
import { savedMatches } from "./saved-matches.ts";
import { storedSession } from "./session.tsx";

test("reconoce el celular para enseñar sus pasos", () => {
  expect(installPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36", 5)).toBe("android");
  expect(installPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.6 Mobile/15E148 Safari/604.1", 5)).toBe("ios");
  expect(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.6 Safari/605.1.15", 5)).toBe("ios");
  expect(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.6 Safari/605.1.15", 0)).toBe("computer");
  expect(installPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBe("computer");
});

test("el manifiesto abre la app y sus iconos existen con la medida que dicen", () => {
  const file = (path: string) => new URL(`../../public${path}`, import.meta.url);
  const manifest = JSON.parse(readFileSync(file("/manifest.webmanifest"), "utf8"));
  expect(manifest.start_url).toBe("/inicio");
  expect(manifest.id).toBe("/");
  const png = [...manifest.icons, { src: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }].filter((icon) => icon.type === "image/png");
  expect(png.map((icon) => icon.sizes).sort()).toEqual(["180x180", "192x192", "512x512", "512x512"]);
  for (const icon of png) {
    const data = readFileSync(file(icon.src));
    expect(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`).toBe(icon.sizes);
  }
  expect(JSON.stringify(manifest)).not.toContain("/ligas");
});

test("sin señal solo se listan los partidos guardados por esa cuenta", () => {
  const match = (home: string, at: string) => JSON.stringify({ match: { home_team_id: "a", away_team_id: "b", scheduled_at: at }, teams: [{ id: "b", name: "Visita" }, { id: "a", name: home }] });
  const store = new Map([
    ["silkka.match.ana.1", match("Viejo", "2027-01-02T10:00:00Z")], ["silkka.match.ana.2", match("Nuevo", "2027-01-09T10:00:00Z")],
    ["silkka.match.ana.2.checkins", "[]"], ["silkka.match.ana.3", "roto"], ["silkka.match.beto.4", match("Ajeno", "2027-01-09T10:00:00Z")],
  ]);
  const keys = [...store.keys()];
  const storage = { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (key: string) => store.get(key) ?? null };
  expect(savedMatches("ana", storage)).toEqual([
    { id: "2", name: "Nuevo vs Visita", at: "2027-01-09T10:00:00Z" }, { id: "1", name: "Viejo vs Visita", at: "2027-01-02T10:00:00Z" },
  ]);
});

test("la sesión guardada solo se acepta si está completa", () => {
  const storage = (value: string) => ({ length: 2, key: (i: number) => ["otra", "sb-local-auth-token"][i] ?? null, getItem: (key: string) => key === "otra" ? "x" : value });
  expect(storedSession(storage(JSON.stringify({ user: { id: "ana" }, refresh_token: "r" })))?.user.id).toBe("ana");
  expect(storedSession(storage(JSON.stringify({ user: null })))).toBeNull();
  expect(storedSession(storage("roto"))).toBeNull();
});

test("la app de Google Play se reconoce y su archivo de enlace coincide con el proyecto de Android", () => {
  expect(cameFromPlay("?origen=play", "")).toBe(true);
  expect(cameFromPlay("", "android-app://com.silkkasports.app/")).toBe(true);
  expect(cameFromPlay("", "https://silkkasports.com/")).toBe(false);
  expect(cameFromPlay("?origen=ios", "")).toBe(true);
  expect(cameFromPlay("", "", "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 SilkkaiOS/1.0")).toBe(true);
  expect(cameFromPlay("?origen=otro", "", "Mozilla/5.0 (iPhone) Safari/604.1")).toBe(false);
  const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
  const [link] = JSON.parse(read("apps/web/public/.well-known/assetlinks.json"));
  expect(link.target.package_name).toBe(PLAY_PACKAGE);
  for (const print of link.target.sha256_cert_fingerprints) expect(print).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  expect(read("android/app/build.gradle")).toContain(`applicationId "${PLAY_PACKAGE}"`);
  expect(read("android/app/build.gradle")).toContain("/inicio?origen=play");
});

test("la app de iPhone usa el mismo identificador y el agente que la web reconoce", () => {
  const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
  expect(read("ios/project.yml")).toContain(`PRODUCT_BUNDLE_IDENTIFIER: ${PLAY_PACKAGE}`);
  const swift = read("ios/Silkka/Silkka.swift");
  expect(swift).toContain(`userAgent = "${IOS_AGENT}`);
  expect(swift).toContain(`URLQueryItem(name: "origen", value: "ios")`);
});
