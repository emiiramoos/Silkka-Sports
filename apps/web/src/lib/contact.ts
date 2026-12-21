// Direcciones públicas de Silkka Sports. Los alias se administran en Google Workspace.
export const WEB_DOMAIN = "silkkasports.com";
export const WEB_URL = `https://${WEB_DOMAIN}`;
export const MAIL_DOMAIN = "silkkasports.com.mx";

const mail = (tag: string) => `${tag}@${MAIL_DOMAIN}`;

export const EMAILS = {
  contact: mail("contacto"),
  support: mail("soporte"),
  sales: mail("ventas"),
  billing: mail("facturacion"),
  privacy: mail("privacidad"),
  security: mail("seguridad"),
} as const;

// Solo se enlaza `mailto:` a direcciones con caracteres seguros: una dirección con `?`, `&` o `%`
// podría precargar asunto o copias en el cliente de correo (REVISION-5600 #8).
const SAFE_EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
export function mailtoHref(address: string | null | undefined): string | undefined {
  return address && SAFE_EMAIL.test(address) ? `mailto:${address}` : undefined;
}
