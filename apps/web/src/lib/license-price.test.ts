import { expect, it } from "vitest";
import { licensePrice } from "./license-price.ts";

it("cotiza categorías en centavos con la tarifa del catálogo", () => {
  const price = licensePrice(250000);
  expect(price.amount).toBe("$2,500");
  expect(price.quote("4")).toEqual({ count: 4, total: "$10,000" });
  expect(licensePrice(12345).quote("3")).toEqual({ count: 3, total: "$370.35" });
});

it("evita cotizaciones parciales, negativas o fuera del rango seguro", () => {
  for (const value of ["", "0", "-1", "1.5", "1e2", "9999999999999999"]) {
    expect(licensePrice(250000).quote(value)).toBeNull();
  }
});
