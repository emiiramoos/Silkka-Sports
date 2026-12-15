import { formatMXN } from "@silkka/shared";

export const money = (cents: number) => formatMXN(cents).replace(/\.00$/, "");

export function licensePrice(categoryPriceCents: number) {
  return {
    amount: money(categoryPriceCents),
    terms: "pago único por categoría · la licencia dura lo que dura tu torneo",
    quote(value: string) {
      const count = Number(value);
      const total = count * categoryPriceCents;
      if (!/^\d+$/.test(value) || count < 1 || !Number.isSafeInteger(total)) return null;
      return { count, total: money(total) };
    },
  };
}
