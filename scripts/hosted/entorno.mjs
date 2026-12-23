// Los dos sitios en internet y sus candados. Todos los scripts de esta carpeta leen de aquí a cuál apuntan:
//   (sin nada)                    → versión de PRUEBAS, con datos ficticios
//   SILKKA_ENTORNO=definitivo     → sitio definitivo; exige además SILKKA_APROBADO=si, que solo se pone
//                                   cuando el propietario dio el visto bueno para esa acción.
export const TEST_REF = "xqvyzcrqjkiaiwgtolco";
const SITES = {
  pruebas: { worker: "silkka-pruebas", dist: "dist-hosted", envFile: ".env.hosted", mode: "hosted" },
  definitivo: { worker: "silkka-sports", dist: "dist-definitivo", envFile: ".env.definitivo", mode: "definitivo" },
};

export function entorno(env = process.env) {
  const name = env.SILKKA_ENTORNO ?? "pruebas";
  const site = SITES[name];
  if (!site) throw new Error("SILKKA_ENTORNO debe ser pruebas o definitivo");
  const live = name === "definitivo";
  if (live && env.SILKKA_APROBADO !== "si") {
    throw new Error("El sitio definitivo solo se toca con el visto bueno del propietario (SILKKA_APROBADO=si)");
  }
  return { ...site, name, live };
}

/** El proyecto de Supabase al que apunta el entorno. Nunca se cruzan: pruebas solo va al de pruebas. */
export function proyecto(env = process.env) {
  const site = entorno(env);
  const ref = env.SUPABASE_PROJECT_REF;
  if (!ref) throw new Error("Falta SUPABASE_PROJECT_REF");
  if (site.live === (ref === TEST_REF)) throw new Error(`Ese proyecto de Supabase no es el de ${site.name}`);
  return { ...site, ref };
}

export const token = process.env.SUPABASE_ACCESS_TOKEN ?? "proxy-injected";

export async function supabase(method, path, body) {
  const response = await fetch(`https://api.supabase.com/v1${path}`, {
    method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  // En el definitivo no se repite la respuesta completa: puede traer la consulta o datos de una fila.
  if (!response.ok && process.env.SILKKA_ENTORNO === "definitivo") throw new Error(`Supabase ${method}: HTTP ${response.status} ${(/ERROR: +[0-9A-Z]{5}/.exec(text) ?? [""])[0]}`);
  if (!response.ok) throw new Error(`Supabase ${method} ${path.replace(/[a-z]{20}/, "…")}: HTTP ${response.status} ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : [];
}
/** Reglas de acceso de los dos sitios. La pantalla pide lo mismo, pero quien las hace cumplir es el servidor. */
export const ACCESO = {
  mailer_autoconfirm: false, external_anonymous_users_enabled: false, mailer_secure_email_change_enabled: true,
  refresh_token_rotation_enabled: true,
  password_min_length: 10, password_required_characters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789",
  // Con una sesión de más de un día, cambiar la contraseña pide un código por correo. Y siempre se avisa del cambio.
  security_update_password_require_reauthentication: true, mailer_notifications_password_changed_enabled: true,
};
export const consulta = (ref) => (query) => supabase("POST", `/projects/${ref}/database/query`, { query });
export const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
