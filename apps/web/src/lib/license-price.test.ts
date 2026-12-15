import { expect, it } from "vitest";
import { licensePrice, readTiers } from "./license-price.ts";

const tiers = readTiers([{ min_categories: 11, percent: 20 }, { min_categories: 3, percent: 10 }, { bad: true }]);

it("cotiza categorías en centavos con la tarifa del catálogo", () => {
  const price = licensePrice(250000);
  expect(price.amount).toBe("$2,500");
  expect(price.quote("4")).toMatchObject({ count: 4, total: "$10,000", percent: 0 });
  expect(licensePrice(12345).quote("3")).toMatchObject({ count: 3, total: "$370.35" });
});

it("aplica 10 % desde 3 categorías y 20 % desde 11, solo a las extra", () => {
  const price = licensePrice(250000, tiers);
  expect(tiers).toEqual([{ min_categories: 3, percent: 10 }, { min_categories: 11, percent: 20 }]);
  expect(price.quote("2")).toMatchObject({ total: "$5,000", percent: 0, next: { percent: 10, missing: 1 } });
  expect(price.quote("3")).toMatchObject({ total: "$7,000", saved: "$500", unit: "$2,250", next: { percent: 20, missing: 8 } });
  expect(price.quote("11")).toMatchObject({ total: "$22,500", saved: "$5,000", percent: 20, next: null });
  // En el alta la primera licencia ya está pagada: hoy solo se cobran las extra.
  expect(price.quote("3", 1)).toMatchObject({ extra: 2, totalCents: 450000 });
  expect(price.quote("1", 1)).toMatchObject({ extra: 0, totalCents: 0 });
  expect(price.quote("11", 1)).toMatchObject({ totalCents: 2000000 });
});

it("evita cotizaciones parciales, negativas o fuera del rango seguro", () => {
  for (const value of ["", "0", "-1", "1.5", "1e2", "9999999999999999"]) {
    expect(licensePrice(250000).quote(value)).toBeNull();
  }
});
