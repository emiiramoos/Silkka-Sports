/** D-15b · Abre el bot de ayuda desde cualquier pantalla (p. ej. Mi cuenta → Ayuda y soporte). */
export const HELP_EVENT = "silkka:help";
export function openHelp() {
  window.dispatchEvent(new Event(HELP_EVENT));
}
