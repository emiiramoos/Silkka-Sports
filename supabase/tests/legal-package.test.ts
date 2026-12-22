import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database, LegalDocumentKind } from "../../packages/types/src/database.ts";
import { ORG, anon, confirmedFixture, email, signIn } from "./env.ts";

type Client = SupabaseClient<Database>;
const published = {
  privacy_notice: 6, terms_user: 4, terms_organizer: 4,
  privacy_short: 2, security_policy: 2, minors_image: 2, local_storage: 2, payments: 3,
} satisfies Record<LegalDocumentKind, number>;
const fixture = () => confirmedFixture(`legal.ficticia.${randomUUID()}@demo.silkka.test`);

async function pending(client: Client, organizer = false) {
  const { data, error } = await client.rpc("my_pending_legal", { p_organizer: organizer });
  if (error) throw error;
  return data;
}

describe("Paquete legal de diciembre de 2026", () => {
  it("anon consulta las ocho versiones vigentes con su advertencia y resumen", async () => {
    const { data, error } = await (anon() as Client).from("legal_documents").select("*").order("version", { ascending: false });
    if (error) throw error;
    for (const [kind, version] of Object.entries(published)) {
      const doc = data.find((d) => d.kind === kind);
      expect(doc).toMatchObject({ version, legal_review_pending: false, status: "approved" });
      expect(doc?.published_at).toBeTruthy();
      expect(doc?.body).toMatch(/^## En corto\n\n(?:- [^\n]+\n){5,8}\n## /);
      expect(doc?.body).not.toMatch(/POR DEFINIR|revisión legal|Borrador pendiente/i);
      expect(doc?.body).not.toMatch(/\b(IVA|INAI)\b/i);
    }
  });

  it("solo pide las últimas versiones obligatorias y no genera recibos informativos", async () => {
    const { client } = await fixture();
    const user = client as Client;
    const general = await pending(user);
    expect(general.map((d) => `${d.kind}:${d.version}`).sort()).toEqual(["privacy_notice:6", "terms_user:4"]);
    const owner = await pending(user, true);
    expect(owner.map((d) => `${d.kind}:${d.version}`).sort()).toEqual(["privacy_notice:6", "terms_organizer:4", "terms_user:4"]);
    const { data, error } = await user.from("legal_documents").select("id");
    if (error) throw error;
    // Incluso si el cliente incluye IDs de todas las versiones y guías.
    expect((await user.rpc("accept_current_legal", { p_organizer: true, p_document_ids: data.map((d) => d.id) })).error).toBeNull();
    expect(await pending(user, true)).toEqual([]);
    const receipts = await user.from("legal_acceptances").select("document_id");
    expect(receipts.error).toBeNull();
    expect(receipts.data?.map((r) => r.document_id).sort()).toEqual(owner.map((d) => d.id).sort());
  });

  it("deja las demos al corriente sin recibos de guías ni términos de dueño para árbitros", async () => {
    for (const role of ["owner", "arbitro"] as const) {
      const client = await signIn(email(role, ORG.valle)) as Client;
      expect(await pending(client)).toEqual([]);
      const { data, error } = await client.from("legal_acceptances").select("legal_documents(kind)");
      if (error) throw error;
      expect(data.map((r) => r.legal_documents?.kind).sort()).toEqual(
        role === "owner" ? ["privacy_notice", "terms_organizer", "terms_user"] : ["privacy_notice", "terms_user"],
      );
    }
  });

  it("impide escribir documentos o fabricar y alterar recibos de otra cuenta, incluso como superadmin", async () => {
    const victim = await fixture();
    const user = victim.client as Client;
    const docs = await pending(user);
    expect((await user.rpc("accept_current_legal", { p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
    const { data: receipt, error } = await user.from("legal_acceptances").select("id").eq("document_id", docs[0]!.id).single();
    if (error) throw error;
    const [organizer] = await pending(user, true);
    const other = await fixture();
    const admin = await signIn("superadmin@demo.silkka.test");
    for (const client of [anon(), other.client, admin] as Client[]) {
      expect((await client.from("legal_documents").insert({
        kind: "privacy_notice", version: 999, title: "Ficticio", body: "Documento ficticio",
      })).error?.code).toBe("42501");
      expect((await client.from("legal_documents").update({ title: "Cambio ficticio" }).eq("id", docs[0]!.id)).error?.code).toBe("42501");
      expect((await client.from("legal_acceptances").insert({ user_id: victim.id, document_id: organizer!.id })).error?.code).toBe("42501");
      expect((await client.from("legal_acceptances").update({ accepted_at: "2000-01-01" }).eq("id", receipt.id)).error?.code).toBe("42501");
      expect((await client.from("legal_acceptances").delete().eq("id", receipt.id)).error?.code).toBe("42501");
    }
    expect(await pending(user, true)).toEqual([organizer]);
  });
});
