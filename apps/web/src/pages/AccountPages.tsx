import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Field } from "@silkka/ui";
import { Avatar } from "../components/Avatar.tsx";
import { BackLink } from "../components/BackLink.tsx";
import { avatarUrl, removeAvatar, uploadAvatar } from "../lib/avatar.ts";
import { clearInvitation, clearTrial } from "../lib/account-flow.ts";
import { signedOutPath } from "../lib/install.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { maybe, must, useAsync } from "../lib/useAsync.ts";
import { PasswordForm } from "./Auth.tsx";
import { accountDate } from "./Legal.tsx";

/** D-15b · Cada opción de Mi cuenta abre su propia página. */
function AccountPage({ title, children }: { title: string; children: ReactNode }) {
  return <section className="sk-container section settings sk-stack">
    <BackLink className="settings-back" fallback="/cuenta" />
    <h1>{title}</h1>
    {children}
  </section>;
}

/** Foto de perfil con URL firmada (el bucket es privado). */
export function ProfileAvatar({ path, name, className }: { path: string | null | undefined; name: string; className: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    void avatarUrl(path).then((next) => { if (alive) setUrl(next); });
    return () => { alive = false; };
  }, [path]);
  return <Avatar className={className} name={name} src={url} photo={!!url} />;
}

const cleanPhone = (value: string) => value.replace(/[\s().-]/g, "");

export function ProfilePage() {
  const { session } = useSession();
  const id = session?.user.id ?? "";
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = useAsync(async () => {
    const [row, contact] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", id).single(),
      supabase.from("profile_contacts").select("phone, avatar_path").eq("user_id", id).maybeSingle(),
    ]);
    const own = maybe(contact);
    return { ...must(row), phone: own?.phone ?? "", avatar_path: own?.avatar_path ?? null };
  }, [id]);
  const data = profile.data;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name")).trim();
    const phone = cleanPhone(String(form.get("phone")));
    setError("");
    setMessage("");
    if (!name) return setError("Escribe tu nombre.");
    if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) return setError("Escribe un teléfono de 10 dígitos (puedes empezar con +52).");
    setBusy(true);
    const [named, contact] = await Promise.all([
      supabase.from("profiles").update({ display_name: name }).eq("id", id),
      supabase.from("profile_contacts").upsert({ user_id: id, phone: phone || null }),
    ]);
    setBusy(false);
    if (named.error || contact.error) return setError("No pudimos guardar tu perfil. Intenta de nuevo.");
    setMessage("Perfil actualizado.");
    profile.reload();
  }

  async function changePhoto(file: File | undefined) {
    if (!file || !data) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await uploadAvatar(id, file, data.avatar_path);
      setMessage("Foto actualizada.");
      profile.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No pudimos guardar tu foto.");
    } finally {
      setBusy(false);
    }
  }

  async function dropPhoto() {
    if (!data) return;
    setBusy(true);
    setError("");
    try {
      await removeAvatar(id, data.avatar_path);
      setMessage("Quitamos tu foto.");
      profile.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No pudimos quitar tu foto.");
    } finally {
      setBusy(false);
    }
  }

  const name = data?.display_name ?? "";
  return <AccountPage title="Mi perfil">
    {message && <p role="status" className="settings__note">{message}</p>}
    {error && <Alert tone="danger">{error}</Alert>}
    {profile.error && <Alert tone="danger">No pudimos cargar tu perfil.</Alert>}
    <div className="settings-group settings-photo">
      <ProfileAvatar className="settings-avatar settings-avatar--big" path={data?.avatar_path} name={name || session?.user.email || ""} />
      <div className="settings-photo__actions">
        <label className={`sk-btn sk-btn--ghost settings-photo__input${busy || !data ? " is-disabled" : ""}`}>
          <input type="file" accept="image/*" disabled={busy || !data} aria-label={data?.avatar_path ? "Cambiar mi foto" : "Agregar mi foto"}
            onChange={(event) => { void changePhoto(event.target.files?.[0]); event.target.value = ""; }} />
          <span>{data?.avatar_path ? "Cambiar foto" : "Agregar foto"}</span>
        </label>
        {data?.avatar_path && <Button variant="ghost" disabled={busy} onClick={() => void dropPhoto()}>Quitar foto</Button>}
      </div>
      <small className="sk-help">Solo tú ves tu foto. Usa una imagen tuya; se recorta en cuadrado.</small>
    </div>
    {/* Sin el perfil cargado no se escribe: los campos se reinician al llegar los datos y se perdería lo escrito. */}
    <form className="settings-group settings-panel sk-stack" onSubmit={save}>
      <Field label="Nombre" htmlFor="account-name">
        <input key={name} id="account-name" name="name" className="sk-input" disabled={!data} required maxLength={120} defaultValue={name} autoComplete="name" />
      </Field>
      <Field label="Correo electrónico" htmlFor="account-email" help="Es el correo con el que entras; no se puede cambiar aquí.">
        <input id="account-email" className="sk-input" readOnly value={session?.user.email ?? ""} />
      </Field>
      <Field label="Teléfono" htmlFor="account-phone" help="Opcional. Solo tú lo ves.">
        <input key={data?.phone} id="account-phone" name="phone" className="sk-input" disabled={!data} type="tel" inputMode="tel" maxLength={20}
          autoComplete="tel" placeholder="55 1234 5678" defaultValue={data?.phone ?? ""} />
      </Field>
      <Button type="submit" disabled={busy || profile.loading}>Guardar perfil</Button>
    </form>
  </AccountPage>;
}

export function SecurityPage() {
  const nav = useNavigate();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function signOutEverywhere() {
    setBusy(true);
    const result = await supabase.auth.signOut({ scope: "global" });
    setBusy(false);
    if (result.error) return setError("No pudimos cerrar tus sesiones. Intenta de nuevo.");
    clearInvitation();
    clearTrial();
    nav(signedOutPath());
  }
  return <AccountPage title="Contraseña y seguridad">
    {message && <p role="status" className="settings__note">{message}</p>}
    {error && <Alert tone="danger">{error}</Alert>}
    <div className="settings-group settings-panel sk-stack">
      <h2 className="settings-group__title settings-group__title--flush">Cambiar contraseña</h2>
      <PasswordForm onSaved={() => setMessage("Contraseña actualizada.")} />
    </div>
    <div className="settings-group settings-panel sk-stack">
      <h2 className="settings-group__title settings-group__title--flush">Sesiones</h2>
      <p className="sk-muted">Si perdiste tu teléfono o entraste en una computadora ajena, cierra la sesión en todos lados.</p>
      <Button variant="ghost" disabled={busy} onClick={() => void signOutEverywhere()}>Cerrar sesión en todos los dispositivos</Button>
    </div>
  </AccountPage>;
}

export function ReceiptsPage() {
  const { session } = useSession();
  const id = session?.user.id ?? "";
  const receipts = useAsync(async () => must(await supabase.from("legal_acceptances")
    .select("id, accepted_at, legal_documents(title, version)").eq("user_id", id).order("accepted_at", { ascending: false })), [id]);
  return <AccountPage title="Documentos que aceptaste">
    <div className="settings-group settings-panel">
      {receipts.loading && <p role="status">Cargando documentos…</p>}
      {receipts.error && <Alert tone="danger">No pudimos cargar los documentos aceptados.</Alert>}
      {receipts.data?.length === 0 && <p className="sk-muted">Sin documentos aceptados.</p>}
      {!!receipts.data?.length && <ul className="settings-receipts">{receipts.data.map(({ id, accepted_at, legal_documents }) =>
        <li key={id}><strong>{legal_documents?.title}</strong><small>Versión {legal_documents?.version} · {accountDate(accepted_at)}</small></li>)}</ul>}
    </div>
  </AccountPage>;
}
