import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

// S-02 · Anti-bots con Cloudflare Turnstile (gratuito). La llave del sitio es pública.
// Sin VITE_TURNSTILE_SITE_KEY (desarrollo local y E2E) no se muestra nada y el servidor
// tampoco pide captcha. La llave secreta solo vive en Supabase (Auth y Vault).
const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const captchaEnabled = SITE_KEY !== "";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"));
    script.onerror = () => { loading = null; script.remove(); reject(new Error("turnstile")); };
    document.head.appendChild(script);
  });
  return loading;
}

export type CaptchaHandle = { reset: () => void };

/** Widget de verificación. `onToken` recibe el token, o "" cuando caduca, falla o se reinicia. */
export const Captcha = forwardRef<CaptchaHandle, { action: string; onToken: (token: string) => void; onError?: () => void }>(
  function Captcha({ action, onToken, onError }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const callbacks = useRef({ onToken, onError });
    callbacks.current = { onToken, onError };

    useImperativeHandle(ref, () => ({
      reset() {
        callbacks.current.onToken("");
        if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
      },
    }), []);

    useEffect(() => {
      if (!captchaEnabled) return;
      let cancelled = false;
      loadTurnstile().then((turnstile) => {
        if (cancelled || !box.current) return;
        widget.current = turnstile.render(box.current, {
          sitekey: SITE_KEY,
          action,
          language: "es",
          theme: "light",
          size: "flexible",
          callback: (token: string) => callbacks.current.onToken(token),
          "expired-callback": () => callbacks.current.onToken(""),
          "error-callback": () => { callbacks.current.onToken(""); callbacks.current.onError?.(); },
        });
      }).catch(() => callbacks.current.onError?.());
      return () => {
        cancelled = true;
        callbacks.current.onToken("");
        if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
        widget.current = null;
      };
    }, [action]);

    if (!captchaEnabled) return null;
    return <div className="sk-captcha" ref={box} />;
  },
);

export const CAPTCHA_ERROR = "No pudimos comprobar que eres una persona. Recarga la página e intenta de nuevo.";
