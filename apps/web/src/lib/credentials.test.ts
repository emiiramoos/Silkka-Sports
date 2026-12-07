import { createHash } from "node:crypto";
import jsQR from "jsqr";
import { encode } from "uqr";
import { describe, expect, it } from "vitest";
import { enqueueCheckin, findScannedPlayer, parseCredentialQr, type CheckinItem } from "./credentials.ts";

const token = "Ficticio0123456789+/ABCD";
const payload = `SLK1.${token}`;

describe("QR de credenciales", () => {
  it("valida el prefijo, formato y longitud del código", () => {
    expect(parseCredentialQr(payload)).toBe(token);
    for (const invalid of [token, payload + "\n", payload + "a", payload.slice(0, -1), payload.replace("+", "_"), payload.replace("SLK1", "SLK2")]) {
      expect(parseCredentialQr(invalid)).toBeNull();
    }
  });

  it("busca el jugador por la huella SHA-256 del token", async () => {
    const row = { id: "jugador-ficticio", token_sha256: createHash("sha256").update(token).digest("hex") };
    await expect(findScannedPlayer(payload, [row])).resolves.toBe(row);
    await expect(findScannedPlayer(payload.replace("ABCD", "ABCA"), [row])).resolves.toBeUndefined();
    await expect(findScannedPlayer(token, [row])).resolves.toBeUndefined();
  });

  it("decodifica con jsQR la matriz de uqr rasterizada con margen", () => {
    const qr = encode(payload, { border: 4, ecc: "M" });
    const scale = 8;
    const size = qr.size * scale;
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tone = qr.data[Math.floor(y / scale)]?.[Math.floor(x / scale)] ? 0 : 255;
        pixels.set([tone, tone, tone, 255], (y * size + x) * 4);
      }
    }
    expect(jsQR(pixels, size, size)?.data).toBe(payload);
  });
});

describe("Cola de registros", () => {
  it("conserva el primer contenido de cada client_checkin_id", () => {
    const first: CheckinItem = { client_checkin_id: "registro-1", player_id: "jugador-1", method: "manual", checked_in_at: "2026-12-07T18:00:00Z" };
    const next = { ...first, client_checkin_id: "registro-2", player_id: "jugador-2" };
    const items = enqueueCheckin([], first);
    expect(enqueueCheckin(items, { ...first, method: "qr" })).toEqual([first]);
    expect(enqueueCheckin(items, next)).toEqual([first, next]);
    expect(items).toEqual([first]);
  });
});
