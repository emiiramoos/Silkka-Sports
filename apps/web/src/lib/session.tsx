import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { type OrgRole } from "@silkka/shared";
import { sendMatches } from "./native.ts";
import { clearPhotoUrls } from "./player-photos.ts";
import { supabase } from "./supabase.ts";

export interface MembershipInfo {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roles: OrgRole[];
  organizationRoles: OrgRole[];
}

interface SessionState {
  session: Session | null;
  loading: boolean;
  memberships: MembershipInfo[];
  isPlatformAdmin: boolean;
  isReferee: boolean;
  recovery: boolean;
  /** Se abrió sin señal: los permisos se consultan en cuanto vuelva. */
  waitingSignal: boolean;
  refresh: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  return import.meta.env.VITE_PREVIEW === "1" ? <PreviewSessionProvider>{children}</PreviewSessionProvider> : <LiveSessionProvider>{children}</LiveSessionProvider>;
}

function PreviewSessionProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<typeof import("../preview/data.ts")>();
  useEffect(() => { void import("../preview/data.ts").then(setData); }, []);
  return <Ctx.Provider value={{
    session: data?.demoSession ?? null, memberships: data?.memberships ?? [], loading: !data,
    isPlatformAdmin: false, isReferee: Boolean(data), recovery: false, waitingSignal: false, refresh: async () => {},
  }}>{children}</Ctx.Provider>;
}

/** La sesión guardada en este dispositivo. Solo sirve para abrir sin señal: el servidor sigue validando cada petición. */
export function storedSession(storage: Pick<Storage, "length" | "key" | "getItem"> = localStorage): Session | null {
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
    try {
      const saved = JSON.parse(storage.getItem(key) ?? "") as Session;
      if (saved?.user?.id && saved.refresh_token) return saved;
    } catch { /* guardado dañado: se pide entrar */ }
  }
  return null;
}

function LiveSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [memberships, setMemberships] = useState<MembershipInfo[]>([]);
  const [isPlatformAdmin, setAdmin] = useState(false);
  const [isReferee, setReferee] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [waitingSignal, setWaiting] = useState(false);
  const request = useRef(0);

  async function loadProfile(s: Session | null) {
    const current = ++request.current;
    if (!s) {
      setMemberships([]);
      setAdmin(false);
      setReferee(false);
      setWaiting(false);
      return;
    }
    if (!navigator.onLine) { setWaiting(true); return; }
    const [mem, admin, refs] = await Promise.all([
      supabase.rpc("my_organization_roles"),
      supabase.from("platform_admins").select("user_id").eq("user_id", s.user.id).maybeSingle(),
      supabase.from("referees").select("id").eq("user_id", s.user.id).eq("status", "active").limit(1),
    ]);
    if (request.current !== current) return;
    const byOrg = new Map<string, MembershipInfo>();
    for (const m of mem.data ?? []) {
      const cur = byOrg.get(m.organization_id) ?? {
        organizationId: m.organization_id,
        organizationName: m.name,
        organizationSlug: m.slug,
        roles: [],
        organizationRoles: [],
      };
      if (!cur.roles.includes(m.role)) cur.roles.push(m.role);
      if (!m.league_id && !m.team_id) cur.organizationRoles.push(m.role);
      byOrg.set(m.organization_id, cur);
    }
    setMemberships([...byOrg.values()]);
    setAdmin(Boolean(admin.data));
    setReferee((refs.data?.length ?? 0) > 0);
    setWaiting(false);
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let activeUser: string | undefined;
    // Sin señal, una sesión vencida no se puede renovar y se tomaría como cerrada: el árbitro perdería el acceso a su partido.
    const offline = navigator.onLine ? null : storedSession();
    if (offline) {
      activeUser = offline.user.id;
      setSession(offline);
      setWaiting(true);
      setLoading(false);
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (offline && event === "INITIAL_SESSION") return;
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (!s) setRecovery(false);
      if (event !== "INITIAL_SESSION" && activeUser === s?.user.id) return;
      clearPhotoUrls();
      if (!s) void sendMatches([]); // Al cerrar sesión, el iPhone quita avisos y widget.
      activeUser = s?.user.id;
      setLoading(true);
      // Diferido para no bloquear el callback de auth.
      clearTimeout(timer);
      timer = setTimeout(() => {
        void loadProfile(s).then(() => {
          if (activeUser === s?.user.id) setLoading(false);
        });
      }, 0);
    });
    return () => {
      ++request.current;
      clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, []);

  // Al volver la señal se completa lo que faltó, sin quitar de la pantalla lo que se esté haciendo.
  useEffect(() => {
    if (!waitingSignal) return;
    const retry = () => void supabase.auth.getSession().then(({ data }) => { if (data.session) return loadProfile(data.session); });
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [waitingSignal]);

  return (
    <Ctx.Provider value={{ session, loading, memberships, isPlatformAdmin, isReferee, recovery, waitingSignal, refresh: async () => loadProfile((await supabase.auth.getSession()).data.session) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession fuera de SessionProvider");
  return v;
}
