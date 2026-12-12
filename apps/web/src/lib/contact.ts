/**
 * Dominios y correos oficiales. Todos los correos llegan al mismo buzón de Google Workspace
 * (admin@) con una etiqueta "+tema" para poder filtrarlos. Cambiar aquí si cambia el dominio.
 */
export const WEB_DOMAIN = "silkkasports.com";
export const WEB_URL = `https://${WEB_DOMAIN}`;
export const MAIL_DOMAIN = "silkkasports.com.mx";

const mail = (tag: string) => `admin+${tag}@${MAIL_DOMAIN}`;

export const EMAILS = {
  contact: mail("contacto"),
  support: mail("soporte"),
  sales: mail("ventas"),
  billing: mail("facturacion"),
  privacy: mail("privacidad"),
  security: mail("seguridad"),
} as const;
