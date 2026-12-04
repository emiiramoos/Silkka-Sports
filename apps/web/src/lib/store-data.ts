import { supabase } from "./supabase.ts";
import { must } from "./useAsync.ts";

export async function loadBenefits() {
  if (import.meta.env.VITE_PREVIEW === "1") return (await import("../preview/data.ts")).benefits;
  const today = new Date().toISOString().slice(0, 10);
  const [programs, categories, assignments, agreements] = await Promise.all([
    supabase.from("benefit_programs").select("*").eq("audience", "organization").eq("is_active", true)
      .or(`valid_from.is.null,valid_from.lte.${today}`).or(`valid_until.is.null,valid_until.gte.${today}`),
    supabase.from("benefit_categories").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("benefit_program_categories").select("*"),
    supabase.from("public_partner_agreements").select("*").order("partner_name"),
  ]);
  return { programs: must(programs), categories: must(categories), assignments: must(assignments), agreements: must(agreements) };
}

export const TIER_LABELS: Record<string, string> = {
  production: "Producción y personalización",
  product_line: "Productos de línea",
  special: "Proyectos especiales",
};

export const PARTNER_LABELS: Record<string, string> = {
  venue: "Canchas",
  referee: "Árbitros",
  merchant: "Establecimientos",
  supplier: "Proveedores",
};
