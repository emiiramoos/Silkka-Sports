import { supabase } from "./supabase.ts";
import { must, useAsync } from "./useAsync.ts";

export function usePlans() {
  return useAsync(async () => must(await supabase.from("plans").select("*").order("sort_order")), []);
}
