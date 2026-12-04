import { supabase } from "./supabase.ts";
import { must, useAsync } from "./useAsync.ts";

export function usePlans() {
  return useAsync(async () => import.meta.env.VITE_PREVIEW === "1" ? (await import("../preview/data.ts")).plans : must(await supabase.from("plans").select("*").order("sort_order")), []);
}
