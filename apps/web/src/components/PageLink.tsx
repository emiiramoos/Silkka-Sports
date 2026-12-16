import { useSyncExternalStore, type ComponentProps } from "react";
import { Link, NavLink, useLocation, useResolvedPath, type To } from "react-router";

const preference = matchMedia("(prefers-reduced-motion: reduce)");
const subscribe = (notify: () => void) => {
  preference.addEventListener("change", notify);
  return () => preference.removeEventListener("change", notify);
};
// En la vista previa (marco de claude.ai) las transiciones de vista bloquean WebViews móviles.
const canAnimate = () => import.meta.env.VITE_PREVIEW !== "1" && !preference.matches && typeof document.startViewTransition === "function";

// WebKit puede conservar una captura opaca al volver a una vista con filtros de fondo.
function usePageMotion(to: To) {
  const motion = useSyncExternalStore(subscribe, canAnimate);
  const from = useLocation();
  const target = useResolvedPath(to);
  const panel = /^\/panel(?:\/|$)/;
  return motion && !panel.test(from.pathname) && !panel.test(target.pathname);
}

export function PageLink(props: ComponentProps<typeof Link>) {
  const motion = usePageMotion(props.to);
  return <Link {...props} viewTransition={motion && props.viewTransition !== false} />;
}

export function PageNavLink(props: ComponentProps<typeof NavLink>) {
  const motion = usePageMotion(props.to);
  return <NavLink {...props} viewTransition={motion && props.viewTransition !== false} />;
}
