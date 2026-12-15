import { supabase } from "./supabase.ts";
import { must, useAsync } from "./useAsync.ts";

async function loadPlans() {
  return import.meta.env.VITE_PREVIEW === "1" ? (await import("../preview/data.ts")).plans : must(await supabase.from("plans").select("*").eq("is_public", true).eq("is_active", true).order("sort_order"));
}

let lastPlans: Awaited<ReturnType<typeof loadPlans>> | undefined;

export function usePlans() {
  const plans = useAsync(async () => {
    lastPlans = await loadPlans();
    return lastPlans;
  }, []);
  // Use the current catalog during the navigation snapshot while revalidating.
  if (plans.loading && lastPlans) return { ...plans, loading: false, data: lastPlans };
  return plans;
}
