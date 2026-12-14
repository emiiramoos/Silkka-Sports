import { describe, expect, it } from "vitest";
import { maskCurp, normalizeCurp, parseCurp } from "./curp.ts";

// Identificadores sintéticos sin relación con personas.
function ficticio(base: string) {
  let total = 0;
  for (let i = 0; i < base.length; i++)
    total += "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".indexOf(base[i]!) * (18 - i);
  return base + (10 - total % 10) % 10;
}

describe("Identidad por CURP", () => {
  it.each([["000229XNEZZZA", "2000-02-29"], ["990401HNEZZZ0", "1999-04-01"]])("valida el siglo y la fecha de %s", (suffix, birthdate) => {
    const curp = ficticio("XAXX" + suffix);
    expect(normalizeCurp("  " + curp.toLowerCase())).toBe(curp);
    expect(parseCurp(curp)).toEqual({ ok: true, birthdate, sex: suffix![6], state: "NE" });
    expect(maskCurp(curp)).toBe("XAXX************" + curp.slice(-2));
  });
  it("distingue formato, fecha inexistente, futura y dígito", () => {
    const curp = ficticio("XAXX000229XNEZZZA");
    for (const [input, reason] of [[curp.slice(1), /18/], [ficticio("XAXX010229MNEZZZA"), /no existe/],
      [ficticio("XAXX991231XNEZZZA"), /futura/], [curp.slice(0, -1) + ((+curp.slice(-1) + 1) % 10), /verificador/]] as const)
      expect(parseCurp(input)).toEqual({ ok: false, reason: expect.stringMatching(reason) });
  });
});
