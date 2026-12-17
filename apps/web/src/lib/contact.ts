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
