/**
 * Genera supabase/seed/seed.sql con datos 100% FICTICIOS y deterministas.
 *   pnpm seed:generate
 *
 * Dimensionamiento inicial (ver docs/PRODUCT.md §Capacidad):
 *   3 organizaciones × 1 liga × 20 equipos × 18 jugadores = 1,080 jugadores
 *   30 árbitros, 190 partidos por liga (round-robin), primeras jornadas jugadas.
 *
 * Cuentas de prueba (SOLO LOCAL): ver docs/TESTING.md. Contraseña local común.
 * Ningún nombre corresponde a una persona real: se combinan listas genéricas.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { assignSlots, mulberry32, roundRobin } from "../packages/shared/src/index.ts";

const rnd = mulberry32(20261203);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));

/** UUID determinista (formato v4) a partir del PRNG. */
function uuid(): string {
  const h = Array.from({ length: 32 }, () => Math.floor(rnd() * 16).toString(16)).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16] as string, 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const q = (s: string | null | undefined) => (s == null ? "null" : `'${s.replace(/'/g, "''")}'`);
// El calendario ficticio se recorre al día en que se carga el seed, en semanas completas
// (los partidos siguen en sábado): la jornada 7 (2027-02-20 en el calendario base) cae el
// sábado más reciente antes de hoy, así que el árbitro ya la puede iniciar (un partido solo
// se inicia desde su hora programada) y la jornada 8 queda a futuro.
const SHIFT_DAYS = "(7 * floor(((current_date - 1) - date '2027-02-20')::numeric / 7)::integer)";
const shifted = (iso: string) => `(${q(iso)}::timestamptz + ${SHIFT_DAYS} * interval '1 day')`;

const FIRST = ["Diego", "Luis", "Carlos", "Jorge", "Andrés", "Mateo", "Santiago", "Emiliano", "Rodrigo", "Iván", "Raúl", "Hugo", "Óscar", "Pablo", "Tomás", "Adrián", "Bruno", "Gael", "Leonel", "Marco", "Ana", "Sofía", "Valeria", "Camila", "Renata", "Ximena", "Daniela", "Lucía", "Paola", "Fernanda"];
const LAST = ["García", "Hernández", "López", "Martínez", "González", "Pérez", "Rodríguez", "Sánchez", "Ramírez", "Cruz", "Flores", "Gómez", "Morales", "Vázquez", "Reyes", "Jiménez", "Torres", "Díaz", "Ruiz", "Mendoza", "Aguilar", "Ortiz", "Castillo", "Romero", "Herrera", "Medina", "Vargas", "Castro", "Ríos", "Navarro"];
const TEAM_A = ["Atlético", "Deportivo", "Real", "Club", "Unión", "Racing", "Sporting", "Juventud", "Halcones", "Leones", "Toros", "Pumas", "Lobos", "Águilas", "Titanes"];
const TEAM_B = ["Norte", "Sur", "Centro", "Oriente", "Poniente", "Lomas", "Valle", "Colinas", "Bosque", "Río", "Laguna", "Sierra", "Pradera", "Arboleda", "Mirador", "Cumbres", "Jardines", "Alameda", "Fuentes", "Olivos"];
const POS = ["POR", "DEF", "DEF", "DEF", "MED", "MED", "MED", "DEL", "DEL"] as const;
const CUMBRES_PLAYER = "d1000000-0000-4000-8000-000000000003";
const PASSWORD = "SilkkaDemo2026"; // SOLO entorno local. Nunca usar en producción.

const sql: string[] = [
  "-- =====================================================================",
  "-- SEED GENERADO AUTOMÁTICAMENTE por scripts/generate-seed.ts — NO EDITAR",
  "-- Datos ficticios para desarrollo local. Sin información de personas reales.",
  "-- =====================================================================",
  "begin;",
];

const users: { id: string; email: string; name: string }[] = [];
function user(email: string, name: string, id = uuid()): string {
  if (users.some((u) => u.id === id || u.email === email)) throw new Error("Usuario ficticio duplicado");
  users.push({ id, email, name });
  return id;
}

const superadmin = user("superadmin@demo.silkka.test", "Superadmin Silkka");

interface OrgSpec { slug: string; name: string; plan: string; city: string; color: string; accent: string; league: { slug: string; name: string; modality: "f7" | "f11"; gender: "varonil" | "femenil" | "mixto"; approval: "required" | "auto" } }
const ORGS: OrgSpec[] = [
  { slug: "liga-del-valle", name: "Liga del Valle (DEMO)", plan: "silkka_pro", city: "Ciudad Demo Norte", color: "#0B3D2E", accent: "#C8F31D", league: { slug: "libre-varonil", name: "Libre Varonil F7", modality: "f7", gender: "varonil", approval: "required" } },
  { slug: "academia-cumbres", name: "Academia Cumbres (DEMO)", plan: "silkka_pro", city: "Ciudad Demo Centro", color: "#1B2A6B", accent: "#F2B705", league: { slug: "femenil-f11", name: "Femenil F11", modality: "f11", gender: "femenil", approval: "auto" } },
  { slug: "complejo-alameda", name: "Complejo Alameda (DEMO)", plan: "silkka_pro", city: "Ciudad Demo Sur", color: "#5B0E2D", accent: "#3DDC97", league: { slug: "mixta-sabatina", name: "Mixta Sabatina F7", modality: "f7", gender: "mixto", approval: "required" } },
];

const orgSql: string[] = [];
ORGS.forEach((o, oi) => {
  const orgId = uuid();
  const checkinDemo = o.slug === "academia-cumbres";
  const owner = user(`owner.${o.slug}@demo.silkka.test`, `Propietario ${oi + 1} Demo`);
  const coordinator = user(`coordinador.${o.slug}@demo.silkka.test`, `Coordinador ${oi + 1} Demo`);
  const coach = user(`entrenador.${o.slug}@demo.silkka.test`, `Entrenador ${oi + 1} Demo`);
  const refUser = user(`arbitro.${o.slug}@demo.silkka.test`, `Árbitro ${oi + 1} Demo`);

  orgSql.push(`\n-- ---------------- ${o.name} ----------------`);
  orgSql.push(`insert into public.organizations (id, slug, name, primary_color, secondary_color, city, contact_email, created_by) values (${q(orgId)}, ${q(o.slug)}, ${q(o.name)}, ${q(o.color)}, ${q(o.accent)}, ${q(o.city)}, ${q(`contacto@${o.slug}.demo.silkka.test`)}, ${q(owner)});`);
  orgSql.push(`insert into public.subscriptions (organization_id, plan_id, status, current_period_start, current_period_end) values (${q(orgId)}, ${q(o.plan)}, 'active', now() - interval '10 days', now() + interval '20 days');`);

  const leagueId = uuid();
  const seasonId = uuid();
  const compId = uuid();
  orgSql.push(`insert into public.leagues (id, organization_id, slug, name, modality, gender, description, settings) values (${q(leagueId)}, ${q(orgId)}, ${q(o.league.slug)}, ${q(o.league.name)}, '${o.league.modality}', '${o.league.gender}', 'Liga ficticia de demostración.', jsonb_set('{"points":{"win":3,"draw":1,"loss":0},"tiebreakers":["points","goal_difference","goals_for","head_to_head"],"yellow_cards_for_suspension":5,"require_checkin":${checkinDemo}}'::jsonb, '{result_approval}', '"${o.league.approval}"'));`);
  orgSql.push(`insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on) values (${q(seasonId)}, ${q(orgId)}, ${q(leagueId)}, 'Temporada 2027-I', date '2027-01-09' + ${SHIFT_DAYS}, date '2027-06-30' + ${SHIFT_DAYS});`);
  orgSql.push(`insert into public.competitions (id, organization_id, season_id, name, category, format, starts_on, ends_on) values (${q(compId)}, ${q(orgId)}, ${q(seasonId)}, 'Torneo Regular', 'Libre', 'round_robin', date '2027-01-09' + ${SHIFT_DAYS}, date '2027-06-30' + ${SHIFT_DAYS});`);

  const venues = [uuid(), uuid()];
  venues.forEach((v, i) => orgSql.push(`insert into public.venues (id, organization_id, name, address, fields_count) values (${q(v)}, ${q(orgId)}, ${q(`Cancha ${i + 1} — ${o.city}`)}, 'Dirección ficticia', 1);`));

  const referees: string[] = [];
  for (let r = 0; r < 10; r++) {
    const rid = uuid();
    referees.push(rid);
    orgSql.push(`insert into public.referees (id, organization_id, user_id, display_name) values (${q(rid)}, ${q(orgId)}, ${r === 0 ? q(refUser) : "null"}, ${q(`${pick(FIRST)} ${pick(LAST)}`)});`);
  }

  const teamIds: string[] = [];
  const usedNames = new Set<string>();
  const roster = new Map<string, string[]>();
  for (let t = 0; t < 20; t++) {
    let name = "";
    do name = `${pick(TEAM_A)} ${pick(TEAM_B)}`; while (usedNames.has(name));
    usedNames.add(name);
    const tid = uuid();
    teamIds.push(tid);
    orgSql.push(`insert into public.teams (id, organization_id, league_id, name, short_name, primary_color) values (${q(tid)}, ${q(orgId)}, ${q(leagueId)}, ${q(name)}, ${q(name.split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase())}, ${q(`#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, "0")}`)});`);
    const players: string[] = [];
    for (let p = 0; p < 18; p++) {
      const pid = uuid();
      players.push(pid);
      const female = o.league.gender === "femenil" || (o.league.gender === "mixto" && p % 2 === 1);
      const first = female ? pick(FIRST.slice(20)) : pick(FIRST.slice(0, 20));
      const minor = rnd() < 0.05;
      const year = minor ? 2010 : int(1980, 2006);
      const bd = `${year}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`;
      orgSql.push(`insert into public.players (id, organization_id, team_id, first_name, last_name, birthdate, email, sport_name, jersey_number, position, guardian_name) values (${q(pid)}, ${q(orgId)}, ${q(tid)}, ${q(first)}, ${q(`${pick(LAST)} ${pick(LAST)}`)}, '${bd}', ${q(`jugador${oi}${t}${p}@demo.silkka.test`)}, null, ${p + 1}, '${p === 0 ? "POR" : pick(POS)}', ${minor ? q("Tutor Ficticio") : "null"});`);
    }
    roster.set(tid, players);
  }

  orgSql.push(`insert into public.memberships (organization_id, user_id, role) values (${q(orgId)}, ${q(owner)}, 'owner'), (${q(orgId)}, ${q(coordinator)}, 'coordinator'), (${q(orgId)}, ${q(refUser)}, 'referee');`);
  orgSql.push(`insert into public.memberships (organization_id, user_id, role, team_id) values (${q(orgId)}, ${q(coach)}, 'coach', ${q(teamIds[0])});`);

  // Licencia ficticia ya pagada. Los UUID del calendario se mantienen estables.
  orgSql.push(`insert into public.tournament_categories (organization_id,competition_id,name,price_cents,paid_at,created_by)
    select ${q(orgId)},${q(compId)},'Libre',category_price_cents,now(),${q(owner)} from public.plans where id=${q(o.plan)};
    insert into public.tournament_category_teams (organization_id,competition_id,category_id,team_id)
    select c.organization_id,c.competition_id,c.id,t.id from public.tournament_categories c
      join public.teams t on t.organization_id=c.organization_id and t.league_id=${q(leagueId)}
      where c.competition_id=${q(compId)};`);
  // Escenario heredado de dos ligas. Al cambiar al plan nuevo ambas se conservan.
  if (checkinDemo) orgSql.push(`update public.subscriptions set plan_id='profesional' where organization_id=${q(orgId)};
    insert into public.leagues (organization_id,slug,name,is_public)
      values (${q(orgId)},'veteranos-e2e','Veteranos E2E',false);
    update public.subscriptions set plan_id=${q(o.plan)} where organization_id=${q(orgId)};
    -- D-16b: la segunda liga también paga su categoría antes de tener equipos y jugadores.
    insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on)
      select '5e7e2a00-0000-4000-8000-00000000e2e1', ${q(orgId)}, l.id, 'Temporada Veteranos', date '2027-01-09' + ${SHIFT_DAYS}, date '2027-06-30' + ${SHIFT_DAYS}
      from public.leagues l where l.organization_id=${q(orgId)} and l.slug='veteranos-e2e';
    insert into public.competitions (id, organization_id, season_id, name, category, format, starts_on, ends_on)
      values ('5e7e2a00-0000-4000-8000-00000000e2e2', ${q(orgId)}, '5e7e2a00-0000-4000-8000-00000000e2e1', 'Torneo Veteranos', 'Veteranos', 'round_robin', date '2027-01-09' + ${SHIFT_DAYS}, date '2027-06-30' + ${SHIFT_DAYS});
    insert into public.teams (id, organization_id, league_id, name)
      select '5e7e2a00-0000-4000-8000-00000000e2e3', ${q(orgId)}, l.id, 'Olmo Veteranos E2E'
      from public.leagues l where l.organization_id=${q(orgId)} and l.slug='veteranos-e2e';
    insert into public.tournament_categories (id,organization_id,competition_id,name,price_cents,paid_at,created_by)
      select '5e7e2a00-0000-4000-8000-00000000e2e4',${q(orgId)},'5e7e2a00-0000-4000-8000-00000000e2e2','Veteranos',category_price_cents,now(),${q(owner)} from public.plans where id=${q(o.plan)};
    insert into public.tournament_category_teams (organization_id,competition_id,category_id,team_id)
      values (${q(orgId)},'5e7e2a00-0000-4000-8000-00000000e2e2','5e7e2a00-0000-4000-8000-00000000e2e4','5e7e2a00-0000-4000-8000-00000000e2e3');`);

  // Calendario: 190 partidos; 5 jornadas jugadas (aprobadas), la 6 capturada.
  const fixtures = assignSlots(roundRobin(teamIds, { seed: 100 + oi }), {
    firstDate: "2027-01-09",
    kickoffTimes: ["08:00", "10:00", "12:00", "14:00", "16:00"],
    venues: ["0", "1"],
  });
  const demoFixture = checkinDemo ? fixtures.find((f) => f.round === 7) : undefined;
  // Dos partidos de la jornada 7 a horas distintas (así el orden en "Mis partidos" es estable).
  const round7 = fixtures.filter((f) => f.round === 7);
  const currentRoundFixtures = [round7[0], round7.find((f) => f.scheduledAt !== round7[0]?.scheduledAt)].filter(Boolean);
  for (const f of fixtures) {
    const mid = uuid();
    const played = f.round <= 5;
    const submitted = f.round === 6;
    const hs = played || submitted ? int(0, 4) : null;
    const as = played || submitted ? int(0, 3) : null;
    const status = played ? "approved" : submitted ? (o.league.approval === "auto" ? "approved" : "submitted") : "scheduled";
    const demoMatch = f === demoFixture;
    // El árbitro con cuenta de demostración pita los dos primeros partidos de la jornada 7 (la que ya se puede iniciar).
    const currentRound = !checkinDemo && currentRoundFixtures.includes(f);
    const ref = referees[demoMatch || currentRound ? 0 : (f.round + teamIds.indexOf(f.home)) % referees.length] as string;
    // El partido de demostración ya está en su hora (solo se inicia desde la hora programada).
    const scheduledAt = demoMatch ? "now() - interval '20 minutes'" : shifted(f.scheduledAt);
    orgSql.push(`insert into public.matches (id, organization_id, competition_id, round, home_team_id, away_team_id, venue_id, referee_id, scheduled_at, status, home_score, away_score, submitted_at, approved_at) values (${q(mid)}, ${q(orgId)}, ${q(compId)}, ${f.round}, ${q(f.home)}, ${q(f.away)}, ${q(venues[Number(f.venue)])}, ${q(ref)}, ${scheduledAt}, '${status}', ${hs ?? "null"}, ${as ?? "null"}, ${hs === null ? "null" : `${shifted(f.scheduledAt)} + interval '2 hours'`}, ${status === "approved" ? `${shifted(f.scheduledAt)} + interval '3 hours'` : "null"});`);
    if (hs !== null && as !== null) {
      const ev: string[] = [];
      const addGoals = (n: number, team: string) => {
        const ps = roster.get(team) as string[];
        for (let g = 0; g < n; g++) {
          const scorer = ps[int(1, 17)] as string;
          const assist = rnd() < 0.6 ? (ps[int(1, 17)] as string) : null;
          ev.push(`(${q(orgId)}, ${q(mid)}, ${q(uuid())}, 'goal', ${q(team)}, ${q(scorer)}, ${assist && assist !== scorer ? q(assist) : "null"}, ${int(1, 90)})`);
        }
        if (rnd() < 0.5) ev.push(`(${q(orgId)}, ${q(mid)}, ${q(uuid())}, 'yellow_card', ${q(team)}, ${q(ps[int(1, 17)])}, null, ${int(1, 90)})`);
      };
      addGoals(hs, f.home);
      addGoals(as, f.away);
      if (ev.length) orgSql.push(`insert into public.match_events (organization_id, match_id, client_event_id, type, team_id, player_id, related_player_id, minute) values\n  ${ev.join(",\n  ")};`);
    }
  }

  // Finanzas ficticias del organizador.
  teamIds.forEach((tid, i) => {
    const paid = i % 3 !== 0;
    orgSql.push(`insert into public.finance_entries (organization_id, league_id, kind, category, description, amount_cents, team_id, due_on, status, paid_at, payment_method) values (${q(orgId)}, ${q(leagueId)}, 'income', 'team_registration', 'Inscripción Temporada 2027-I', 350000, ${q(tid)}, '2027-01-05', '${paid ? "paid" : "pending"}', ${paid ? "'2027-01-03'" : "null"}, ${paid ? "'transfer'" : "null"});`);
  });
  if (demoFixture) {
    const player = roster.get(demoFixture.home)?.[0];
    if (!player) throw new Error("Falta la jugadora ficticia de credenciales.");
    orgSql.push(`update public.players set first_name = 'Camila', last_name = 'Credencial Ficticia',
      birthdate = '1998-02-01', credential_token = 'DEMOABCDEFGHIJKLMNOPQRST' where id = ${q(player)};`);
    orgSql.push(`update public.athletes set user_id = ${q(CUMBRES_PLAYER)} where id = (
      select athlete_id from public.players where id = ${q(player)}
    );`);
    orgSql.push(`insert into public.memberships (organization_id, user_id, role, team_id)
      values (${q(orgId)}, ${q(CUMBRES_PLAYER)}, 'player', ${q(demoFixture.home)});`);
    orgSql.push(`insert into public.player_credentials (organization_id, player_id, source, activated_at, starts_at, expires_at)
      select organization_id, id, 'included', now() - interval '1 day', now() - interval '1 day',
        now() + case when id = ${q(player)} then interval '15 days' else interval '12 months' end
      from public.players where organization_id = ${q(orgId)};`);
  }

  orgSql.push(`insert into public.finance_entries (organization_id, league_id, kind, category, description, amount_cents, due_on, status, paid_at, payment_method) values (${q(orgId)}, ${q(leagueId)}, 'expense', 'venue_rental', 'Renta de cancha — enero', 1200000, '2027-01-31', 'paid', '2027-01-31', 'transfer'), (${q(orgId)}, ${q(leagueId)}, 'expense', 'referee_fee', 'Arbitrajes — enero', 900000, '2027-01-31', 'pending', null, null);`);
  orgSql.push(`insert into public.sponsors (organization_id, league_id, name, website_url, tier, amount_cents) values (${q(orgId)}, ${q(leagueId)}, 'Patrocinador Ficticio ${oi + 1}', null, 'gold', 1500000);`);
  orgSql.push(`insert into public.announcements (organization_id, league_id, title, body, published_at) values (${q(orgId)}, ${q(leagueId)}, '¡Arranca la Temporada 2027-I!', 'Consulta el calendario completo y la tabla de posiciones en el portal de la liga. (Comunicado de demostración)', now() - interval '3 days');`);
});

user("jugadora.credencial@demo.silkka.test", "Camila Credencial Ficticia", CUMBRES_PLAYER);
const adult = user("player-plus-adulto@demo.silkka.test", "Jugador Adulto Ficticio", "d1000000-0000-4000-8000-000000000001");
const minor = user("player-plus-menor@demo.silkka.test", "Jugador Menor Ficticio", "d1000000-0000-4000-8000-000000000002");
orgSql.push(`update public.athletes a set user_id = ${q(adult)} from public.players p
  where p.athlete_id = a.id and p.email = 'jugador000@demo.silkka.test';`);
orgSql.push(`update public.players set birthdate = '1998-02-01' where email = 'jugador000@demo.silkka.test';`);
orgSql.push(`update public.athletes a set user_id = ${q(minor)} from public.players p
  where p.athlete_id = a.id and p.email = 'jugador010@demo.silkka.test';`);
orgSql.push(`update public.players set birthdate = current_date - interval '15 years', guardian_name = 'Tutor Ficticio'
  where email = 'jugador010@demo.silkka.test';`);

const approver = user("aprobacion@demo.silkka.test", "Aprobación ficticia", "d1000000-0000-4000-8000-000000000004");

// auth.users + identities (solo local).
sql.push("\n-- Usuarios de prueba (contraseña local documentada en docs/TESTING.md)");
for (const u of users) {
  sql.push(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change) values ('00000000-0000-0000-0000-000000000000', ${q(u.id)}, 'authenticated', 'authenticated', ${q(u.email)}, extensions.crypt(${q(PASSWORD)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', ${q(JSON.stringify({ display_name: u.name }))}, now(), now(), '', '', '', '');`);
  sql.push(`insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at) values (gen_random_uuid(), ${q(u.id)}, ${q(u.id)}, jsonb_build_object('sub', ${q(u.id)}, 'email', ${q(u.email)}, 'email_verified', true), 'email', now(), now(), now());`);
}
sql.push(`insert into public.platform_admins (user_id) values (${q(superadmin)}), (${q(approver)});`);
sql.push(...orgSql);
sql.push(`insert into public.platform_expenses (month, category, description, amount_cents, is_cash_out) values ('2027-01-01', 'infraestructura', 'Supabase/Cloudflare (estimado, aún no contratado)', 0, true);`);
sql.push("\n-- Beneficios y productos de demostración. Sin convenios activos.");
const programs = [
  ["profesional", "profesional", "organization", "Pro", 10, "Producción deportiva y productos de línea Silkka."],
  ["empresarial", "empresarial", "organization", "Elite", 15, "Producción, productos de línea y proyectos especiales."],
] as const;
// D-17c: Pro y Elite ya no se ofrecen. Se conservan apagados, como en producción, para el historial.
programs.forEach(([id, plan, audience, name, discount, summary], index) => {
  sql.push(`insert into public.benefit_programs (id, plan_id, audience, name, discount_pct, summary, is_active, sort_order) values (${q(id)}, ${q(plan)}, ${q(audience)}, ${q(name)}, ${discount}, ${q(summary)}, false, ${index + 3});`);
});

const categories = [
  ["uniformes-deportivos", "Uniformes deportivos", "production"],
  ["uniformes-staff", "Uniformes de entrenadores y staff", "production"],
  ["confeccion", "Confección y personalización", "production"],
  ["bordados", "Bordados", "production"],
  ["sublimados", "Sublimados", "production"],
  ["productos-linea", "Productos de línea Silkka", "product_line"],
  ["proyectos-especiales", "Proyectos especiales", "special"],
  ["gran-volumen", "Gran volumen", "special"],
  ["fabricacion", "Fabricación personalizada", "special"],
  ["uniformes-empresariales", "Uniformes empresariales y de eventos", "special"],
  ["corporativos", "Proyectos corporativos", "special"],
  ["colectivos", "Pedidos colectivos", "special"],
  ["aliados", "Productos de aliados", "special"],
  ["soluciones", "Soluciones especiales", "special"],
] as const;

categories.forEach(([slug, name, group], index) => {
  const special = group === "special";
  const description = group === "product_line"
    ? "Botes, termos, tazas, plumas, libretas, gorras, mochilas, bolsas, maletas, accesorios y promocionales."
    : name + " bajo pedido.";
  const minimum = group === "production" ? 5 : special ? 20 : 1;
  const wholesale = special ? "El mayoreo se confirma en la cotización." : null;
  const conditions = special ? "La disponibilidad y los tiempos se confirman antes de producir." : "Sujeto al mínimo de pedido y a disponibilidad.";
  sql.push(`insert into public.benefit_categories (id, slug, name, description, tier_group, requires_quote, min_quantity, wholesale_terms, conditions, exclusions, sort_order) values (${q(uuid())}, ${q(slug)}, ${q(name)}, ${q(description)}, ${q(group)}, ${special}, ${minimum}, ${q(wholesale)}, ${q(conditions)}, 'El envío se cotiza por separado.', ${index + 1});`);
  // Starter no tiene Beneficios Silkka (estrategia: se activan desde Pro).
  // Player Plus: uso personal (personalización, bordado, sublimado y línea Silkka); sin producción de equipo ni especiales.
  const personal = ["confeccion", "bordados", "sublimados"].includes(slug) || group === "product_line";
  const eligible = [
    ...(group !== "special" ? ["profesional"] : []),
    ...(["uniformes-deportivos", "uniformes-staff", "productos-linea"].includes(slug) ? ["silkka_pro"] : []),
    "empresarial",
    ...(personal ? ["player_plus"] : []),
  ];
  for (const program of eligible) {
    sql.push(`insert into public.benefit_program_categories (program_id, category_id) select ${q(program)}, id from public.benefit_categories where slug = ${q(slug)};`);
  }
});

const products = [
  ["DEMO-UNIFORME", "uniformes-deportivos", "Uniforme deportivo", "juego", 40000, 20000, 5, true, false],
  ["DEMO-STAFF", "uniformes-staff", "Playera para staff", "pieza", 23000, 13500, 10, true, false],
  ["DEMO-BORDADO", "bordados", "Bordado de escudo", "pieza", 8000, 3500, 5, true, false],
  ["DEMO-SUBLIMADO", "sublimados", "Playera sublimada", "pieza", 30000, 18000, 5, true, false],
  ["DEMO-TERMO", "productos-linea", "Termo deportivo", "pieza", 25000, 15000, 1, true, false],
  ["DEMO-GORRA", "productos-linea", "Gorra de entrenamiento", "pieza", 16000, 8000, 1, true, false],
  ["DEMO-MALETA", "productos-linea", "Maleta deportiva", "pieza", 38000, 18000, 1, false, false],
  ["DEMO-EVENTO", "uniformes-empresariales", "Uniforme para eventos", "juego", 48000, 27000, 20, true, true],
] as const;
products.forEach(([sku, category, name, unit, price, cost, minimum, eligible, quote], index) => {
  sql.push(`insert into public.store_products (id, category_id, sku, name, description, unit, public_price_cents, min_quantity, benefit_eligible, requires_quote, sort_order) select ${q(uuid())}, id, ${q(sku)}, ${q(name)}, 'Producto ficticio de demostración.', ${q(unit)}, ${price}, ${minimum}, ${eligible}, ${quote}, ${index + 1} from public.benefit_categories where slug = ${q(category)};`);
  sql.push(`insert into public.store_product_costs (product_id, direct_cost_cents) select id, ${cost} from public.store_products where sku = ${q(sku)};`);
});
sql.push(`insert into public.partner_agreements (id, kind, partner_name, benefit_text, status, is_public) values (${q(uuid())}, 'venue', 'Cancha Ficticia Demo', 'Texto ficticio para pruebas.', 'negotiating', true);`);
// Player Plus: referencias numeradas en packages/shared/src/wellness.ts.
sql.push(`insert into public.wellness_documents (version, title, body, published_at) values (1,
  'Términos de responsabilidad de Player Plus',
  'Borrador pendiente de revisión legal

El contenido es informativo y general. No sustituye una consulta médica o nutricional. Tú decides si lo aplicas y lo haces bajo tu responsabilidad. Si sientes dolor o malestar, suspende la actividad y consulta a un profesional. Silkka no diagnostica ni trata enfermedades.',
  now());`);

const wellness = [
  ["movimiento-base", "training", -5, -4, null, "Mantén una rutina de movimiento",
    "Elige una actividad que ya conozcas y que puedas hacer a un ritmo cómodo.", "La actividad regular ayuda a mantener la condición física.", [1]],
  ["movilidad", "training", -3, -3, null, "Practica movimientos conocidos",
    "Empieza con movilidad suave y practica desplazamientos con control.", "Un calentamiento estructurado prepara para los movimientos del fútbol.", [6]],
  ["porteria", "training", -3, -2, ["POR"], "Practica tu colocación en portería",
    "Ensaya desplazamientos cortos y colocación con ejercicios que ya practicas con tu entrenador.", "Practicar gestos familiares permite preparar el movimiento antes de exigir más intensidad.", [6]],
  ["jugadores-campo", "training", -3, -2, ["DEF", "MED", "DEL"], "Practica giros y pases",
    "Ensaya cambios de dirección controlados y pases cómodos. Aumenta el ritmo gradualmente si te sientes bien.", "El calentamiento progresivo y el control del movimiento forman parte de la preparación para jugar.", [6]],
  ["preparacion", "training", -2, -1, null, "Prepara el cuerpo sin acumular fatiga",
    "Haz una sesión ligera de técnica conocida. Ajusta la carga con tu entrenador si vienes de jugar.", "Ajustar el esfuerzo a tu capacidad ayuda a sostener la actividad física regular.", [1]],
  ["calentamiento", "training", 0, 0, null, "Calienta antes de jugar",
    "Empieza de forma gradual con movimientos que hayas practicado con tu equipo.", "Un calentamiento estructurado incorpora control del movimiento antes de jugar.", [6]],
  ["comidas-habituales", "nutrition", -5, -2, null, "Organiza tus comidas habituales",
    "Combina alimentos que toleras bien y ajusta tus comidas al horario y al esfuerzo previsto.", "Alimentarte de acuerdo con tu actividad ayuda a cubrir las demandas del entrenamiento.", [2, 3]],
  ["comida-previa", "nutrition", -1, 0, null, "Planea una comida familiar antes de jugar",
    "Elige alimentos que ya toleras, con una fuente de carbohidratos, y deja tiempo suficiente para digerirlos.", "Los carbohidratos aportan energía para el esfuerzo del fútbol.", [2, 3]],
  ["comida-reposicion", "nutrition", 1, 2, null, "Retoma tus comidas regulares",
    "Incluye alimentos con carbohidratos y una fuente de proteína en tus comidas.", "Los carbohidratos ayudan a reponer la energía utilizada y la proteína contribuye a la reparación muscular.", [2, 3]],
  ["agua-rutina", "hydration", -5, -1, null, "Ten agua a la mano",
    "Planea el acceso a agua al entrenar y considera el calor y cuánto sueles sudar.", "La pérdida de líquido varía con la persona, el esfuerzo y el ambiente.", [5]],
  ["agua-partido", "hydration", 0, 2, null, "Hidrátate durante la jornada",
    "Aprovecha las pausas del partido y repón líquidos después. Consulta a un profesional si necesitas un plan individual.", "El esfuerzo y el calor pueden aumentar la pérdida de líquidos.", [3, 5]],
  ["recuperacion-base", "recovery", -5, 0, null, "Deja espacio para descansar",
    "Intercala momentos de descanso y ajusta la actividad a cómo te sientes.", "El entrenamiento y el partido tienen demandas que conviene considerar al planear la recuperación.", [2, 3]],
  ["recuperacion-partido", "recovery", 1, 2, null, "Prioriza la recuperación tras el partido",
    "Descansa o elige movimiento suave que toleres. Si los partidos están cerca, acuerda con tu entrenador cómo reducir la carga.", "Dejar tiempo para descansar, comer e hidratarte apoya la recuperación entre esfuerzos.", [2, 3]],
  ["horario-sueno", "sleep", -5, 2, null, "Reserva tiempo para dormir",
    "Mantén un horario de sueño que te permita descansar lo suficiente y considera la hora del partido al organizar tu noche.", "Una duración suficiente de sueño contribuye a la salud y al funcionamiento diario.", [7]],
] as const;

for (const [slug, category, from, to, positions, title, instructions, rationale, references] of wellness) {
  const positionSql = positions ? `array[${positions.map(q).join(",")}]` : "null";
  sql.push(`insert into public.wellness_content (slug, category, day_from, day_to, positions, title, instructions, rationale, "references", precautions) values
    (${q(slug)}, ${q(category)}, ${from}, ${to}, ${positionSql}, ${q(title)}, ${q(instructions)}, ${q(rationale)},
    ${q(JSON.stringify(references))}, 'Ajusta a tu situación con un profesional. Suspende la actividad y consulta ante dolor o malestar.');`);
}

// Las cuentas ficticias ya aceptaron los documentos de la demostración.
sql.push(`insert into public.legal_acceptances (user_id, document_id)
select u.id, d.id from auth.users u cross join public.legal_documents d
where u.email like '%@demo.silkka.test'
  and d.kind in ('privacy_notice', 'terms_user', 'terms_organizer')
  and d.version = (select max(v.version) from public.legal_documents v where v.kind=d.kind and v.published_at<=now()) and d.published_at <= now()
  and (d.kind <> 'terms_organizer' or exists (
    select 1 from public.memberships m where m.user_id = u.id and m.role = 'owner'
  ));`);
// En la demostración local Player Plus está abierto para poder probar su activación; en el sitio sigue «Próximamente».
sql.push("update public.benefit_programs set coming_soon = false where id = 'player_plus';");
sql.push("commit;\n");

const out = resolve(import.meta.dirname, "../supabase/seed/seed.sql");
writeFileSync(out, sql.join("\n"));
console.log(`seed.sql generado: ${users.length} usuarios, ${ORGS.length} organizaciones → ${out}`);
