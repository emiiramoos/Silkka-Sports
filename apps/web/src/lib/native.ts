/** L11 · Puente con la app de iPhone (`ios/`). Fuera de ella no existe y todo esto no hace nada. */
export interface NativeMatch { id: string; title: string; when: string; place: string; at: number; path: string }

type Message = { type: "matches"; matches: NativeMatch[] } | { type: "reminders"; on: boolean } | { type: "credential"; visible: boolean } | { type: "print" };
/** Qué contesta el iPhone: si los avisos están encendidos y si el permiso está negado en Ajustes. */
export interface ReminderState { on: boolean; denied: boolean }

interface Bridge { postMessage(message: Message): Promise<unknown> }
const bridge = () => typeof window === "undefined" ? undefined
  : (window as Window & { webkit?: { messageHandlers?: { silkka?: Bridge } } }).webkit?.messageHandlers?.silkka;

export const inIosApp = () => bridge() !== undefined;
const send = async (message: Message) => bridge()?.postMessage(message).catch(() => undefined);

/** Los partidos que vienen: con ellos el iPhone arma los avisos y el widget. */
export const sendMatches = (matches: NativeMatch[]) => send({ type: "matches", matches }) as Promise<ReminderState | undefined>;
export const setReminders = (on: boolean) => send({ type: "reminders", on }) as Promise<ReminderState | undefined>;
/** Con la credencial en pantalla el iPhone sube el brillo para que el QR se lea al sol. */
export const showingCredential = (visible: boolean) => { void send({ type: "credential", visible }); };

/** Imprimir: la app de iPhone no tiene `window.print`, abre su propia hoja. */
export async function printPage() {
  if (inIosApp()) await send({ type: "print" });
  else window.print();
}
