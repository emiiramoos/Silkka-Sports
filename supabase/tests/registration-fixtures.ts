// Todas las identidades y organizaciones de estas pruebas son ficticias.
import { randomInt, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { legacyOrganization, confirmedFixture, licenseTeams, service } from "./env.ts";

export function value<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(result.error?.message ?? "Falta el registro ficticio");
  return result.data;
}

export async function acceptLegal(client: SupabaseClient, organizer = false) {
  const docs = value(await client.rpc("my_pending_legal", { p_organizer: organizer }));
  const { error } = await client.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: docs.map((d: {id: string}) => d.id) });
  if (error) throw error;
}

export async function organization() {
  const { client: owner } = await confirmedFixture(`staff.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(owner, true);
  const org = value(await legacyOrganization(owner, { p_name: "Organización ficticia", p_slug: "org-" + randomUUID(), p_plan_id: "organizador" })) as string;
  const db = service();
  const league = value(await db.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "ficticia" }).select("id").single()).id as string;
  const team = value(await db.from("teams").insert({ organization_id: org, league_id: league, name: "Equipo ficticio" }).select("id").single()).id as string;
  await licenseTeams(org, [team]); // D-16b: primero la licencia, luego jugadores y links.
  return { owner, org, league, team };
}

export function fictitiousCurp(date = "1992-03-04") {
  const consonants = "BCDFGHJKLMNPQRSTVWXYZ";
  const digits = date.startsWith("19") ? "0123456789" : "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const base = "XAXX" + date.replaceAll("-", "").slice(2) + "XNE" +
    Array.from({ length: 3 }, () => consonants[randomInt(consonants.length)]).join("") + digits[randomInt(digits.length)];
  const sum = [...base].reduce((v,c,i) => v + "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".indexOf(c) * (18-i), 0);
  return base + (10 - sum % 10) % 10;
}

export async function player(box: Awaited<ReturnType<typeof organization>>, birthdate: string | null = "1992-03-04") {
  return value(await service().from("players").insert({ organization_id: box.org, team_id: box.team, birthdate,
    first_name: "Jugador", last_name: "Ficticio" }).select("id, athlete_id").single());
}
