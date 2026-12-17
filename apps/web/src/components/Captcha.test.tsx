import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

it("sin llave del sitio no muestra widget ni carga scripts de terceros", async () => {
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
  vi.resetModules();
  const { Captcha, captchaEnabled } = await import("./Captcha.tsx");
  expect(captchaEnabled).toBe(false);
  expect(renderToStaticMarkup(<Captcha action="contact" onToken={() => {}} />)).toBe("");
  vi.unstubAllEnvs();
});

it("con llave del sitio deja el espacio del widget", async () => {
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
  vi.resetModules();
  const { Captcha, captchaEnabled } = await import("./Captcha.tsx");
  expect(captchaEnabled).toBe(true);
  expect(renderToStaticMarkup(<Captcha action="contact" onToken={() => {}} />)).toBe('<div class="sk-captcha"></div>');
  vi.unstubAllEnvs();
});
