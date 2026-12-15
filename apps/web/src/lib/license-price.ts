import { formatMXN } from "@silkka/shared";

export const money = (cents: number) => formatMXN(cents).replace(/\.00$/, "");

/** Escalón de descuento por volumen, tal como vive en `plans.volume_discounts`. */
export type VolumeTier = { min_categories: number; percent: number };

export function readTiers(value: unknown): VolumeTier[] {
  if (!Array.isArray(value)) return [];
  return value.filter((t): t is VolumeTier => Number.isInteger(t?.min_categories) && Number.isInteger(t?.percent)
    && t.percent >= 0 && t.percent <= 90).sort((a, b) => a.min_categories - b.min_categories);
}

export function volumePercent(tiers: VolumeTier[], count: number) {
  return tiers.reduce((best, t) => (t.min_categories <= count ? Math.max(best, t.percent) : best), 0);
}

/**
 * La primera categoría es la licencia de entrada y se cobra completa. Las demás llevan el
 * descuento del escalón que alcanza el total de categorías. Igual que `public.finish_signup`.
 */
export function licensePrice(categoryPriceCents: number, tiers: VolumeTier[] = []) {
  return {
    amount: money(categoryPriceCents),
    terms: "pago único por categoría · la licencia dura lo que dura tu torneo",
    tiers,
    quote(value: string, paid = 0) {
      const count = Number(value);
      if (!/^\d+$/.test(value) || count < 1 || !Number.isSafeInteger(count * categoryPriceCents)) return null;
      const percent = volumePercent(tiers, count);
      const unitCents = Math.floor((categoryPriceCents * (100 - percent)) / 100);
      const extra = count - 1;
      const first = paid ? 0 : categoryPriceCents;
      const totalCents = first + extra * unitCents;
      const savedCents = extra * (categoryPriceCents - unitCents);
      const next = tiers.find((t) => t.min_categories > count && t.percent > percent);
      return {
        count, extra, percent, unitCents, totalCents, savedCents,
        total: money(totalCents), saved: money(savedCents), unit: money(unitCents),
        next: next ? { percent: next.percent, missing: next.min_categories - count } : null,
      };
    },
  };
}
