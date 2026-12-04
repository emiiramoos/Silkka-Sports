import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { can, type OrgRole } from "@silkka/shared";
import { supabase } from "./supabase.ts";

export interface MembershipInfo {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roles: OrgRole[];
  canRequestStoreQuotes: boolean;
}

interface SessionState {
  session: Session | null;
  loading: boolean;
  memberships: MembershipInfo[];
  isPlatformAdmin: boolean;
  isReferee: boolean;
  refresh: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [memberships, setMemberships] = useState<MembershipInfo[]>([]);
  const [isPlatformAdmin, setAdmin] = useState(false);
  const [isReferee, setReferee] = useState(false);

  async function loadProfile(s: Session | null) {
    if (!s) {
      setMemberships([]);
      setAdmin(false);
      setReferee(false);
      return;
    }
    const [mem, admin, refs] = await Promise.all([
      supabase.from("memberships").select("role, organization_id, league_id, team_id, organizations(name, slug)").eq("user_id", s.user.id),
      supabase.from("platform_admins").select("user_id").eq("user_id", s.user.id).maybeSingle(),
      supabase.from("referees").select("id").eq("user_id", s.user.id).limit(1),
    ]);
    const byOrg = new Map<string, MembershipInfo>();
    for (const m of mem.data ?? []) {
      const org = m.organizations as unknown as { name: string; slug: string } | null;
      const cur = byOrg.get(m.organization_id) ?? {
        organizationId: m.organization_id,
        organizationName: org?.name ?? "",
        organizationSlug: org?.slug ?? "",
        roles: [],
        canRequestStoreQuotes: false,
      };
      cur.roles.push(m.role);
      if (!m.league_id && !m.team_id && can([m.role], "store.request_quote")) cur.canRequestStoreQuotes = true;
      byOrg.set(m.organization_id, cur);
    }
    setMemberships([...byOrg.values()]);
    setAdmin(Boolean(admin.data));
    setReferee((refs.data?.length ?? 0) > 0);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      // Diferido para no bloquear el callback de auth.
      setTimeout(() => void loadProfile(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <Ctx.Provider value={{ session, loading, memberships, isPlatformAdmin, isReferee, refresh: () => loadProfile(session) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession fuera de SessionProvider");
  return v;
}
