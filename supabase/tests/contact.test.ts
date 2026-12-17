import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { anon, email, ORG, signIn } from "./env.ts";

const message = () => ({
  p_name: "Contacto ficticio",
  p_email: `contacto.${randomUUID()}@demo.silkka.test`,
  p_kind: "organizer",
  p_message: "Mensaje ficticio para verificar el formulario.",
  p_phone: "0000000000",
});

describe("Mensajes de contacto", () => {
  it("recibe un mensaje anónimo y registra una auditoría sin datos del formulario", async () => {
    const input = message();
    expect((await anon().rpc("submit_contact_message", input)).error).toBeNull();
    const admin = await signIn("superadmin@demo.silkka.test");
    const row = await admin.from("contact_messages").select("*").eq("email", input.p_email).single();
    expect(row.error).toBeNull();
    expect(row.data).toMatchObject({ name: input.p_name, message: input.p_message, status: "new" });

    const updated = await admin.from("contact_messages").update({ status: "answered" }).eq("id", row.data.id).select("status").single();
    expect(updated.error).toBeNull();
    expect(updated.data?.status).toBe("answered");
    const audit = await admin.from("audit_log").select("action,data").eq("entity", "contact_messages").eq("entity_id", row.data.id);
    expect(audit.error).toBeNull();
    expect(audit.data).toHaveLength(2);
    expect(audit.data).toEqual(expect.arrayContaining([
      { action: "insert", data: null }, { action: "update", data: { status: "answered" } },
    ]));
  });

  it("descarta el campo trampa en silencio y valida campos en el servidor", async () => {
    const input = message();
    expect((await anon().rpc("submit_contact_message", { ...input, p_website: "ficticio" })).error).toBeNull();
    expect((await anon().rpc("submit_contact_message", { ...input, p_email: "invalido" })).error?.code).toBe("22023");
    expect((await anon().rpc("submit_contact_message", { ...input, p_message: "a".repeat(3001) })).error?.code).toBe("22023");
    const admin = await signIn("superadmin@demo.silkka.test");
    const rows = await admin.from("contact_messages").select("id").eq("email", input.p_email);
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual([]);
  });

  it("limita a tres mensajes por correo normalizado incluso con solicitudes concurrentes", async () => {
    const input = message();
    const client = anon();
    const results = await Promise.all(Array.from({ length: 4 }, (_, index) =>
      client.rpc("submit_contact_message", { ...input, p_email: index % 2 ? input.p_email.toUpperCase() : input.p_email })));
    expect(results.filter(({ error }) => !error)).toHaveLength(3);
    expect(results.find(({ error }) => error)?.error?.code).toBe("P0001");
  });

  it("protege lectura, modificación e inserción directa", async () => {
    const input = message();
    const anonymous = anon();
    const owner = await signIn(email("owner", ORG.valle));
    const admin = await signIn("superadmin@demo.silkka.test");
    expect((await owner.rpc("submit_contact_message", input)).error).toBeNull();
    const row = await admin.from("contact_messages").select("id").eq("email", input.p_email).single();
    expect(row.error).toBeNull();
    if (!row.data) throw new Error("Falta el mensaje ficticio");
    const { id } = row.data;

    expect((await anonymous.from("contact_messages").select("id")).error?.code).toBe("42501");
    expect((await anonymous.from("contact_messages").update({ status: "archived" }).eq("id", id)).error?.code).toBe("42501");
    const invisible = await owner.from("contact_messages").select("id").eq("id", id);
    expect(invisible.error).toBeNull();
    expect(invisible.data).toEqual([]);
    const untouched = await owner.from("contact_messages").update({ status: "archived" }).eq("id", id).select("id");
    expect(untouched.error).toBeNull();
    expect(untouched.data).toEqual([]);
    for (const client of [anonymous, owner, admin]) {
      const result = await client.from("contact_messages").insert({
        name: input.p_name, email: input.p_email, kind: input.p_kind, message: input.p_message,
      });
      expect(result.error?.code).toBe("42501");
    }
    expect((await admin.from("contact_messages").update({ message: "Otro texto" }).eq("id", id)).error?.code).toBe("42501");
    const unchanged = await admin.from("contact_messages").select("status").eq("id", id).single();
    expect(unchanged.data?.status).toBe("new");
  });
});
