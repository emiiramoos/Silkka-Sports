import { useSyncExternalStore, type ComponentProps } from "react";
import { Link, NavLink } from "react-router";

const preference = matchMedia("(prefers-reduced-motion: reduce)");
const subscribe = (notify: () => void) => {
  preference.addEventListener("change", notify);
  return () => preference.removeEventListener("change", notify);
};
// En la vista previa (marco de claude.ai) las transiciones de vista bloquean WebViews móviles.
const canAnimate = () => import.meta.env.VITE_PREVIEW !== "1" && !preference.matches && typeof document.startViewTransition === "function";

export function PageLink(props: ComponentProps<typeof Link>) {
  const motion = useSyncExternalStore(subscribe, canAnimate);
  return <Link {...props} viewTransition={motion && props.viewTransition !== false} />;
}

export function PageNavLink(props: ComponentProps<typeof NavLink>) {
  const motion = useSyncExternalStore(subscribe, canAnimate);
  return <NavLink {...props} viewTransition={motion && props.viewTransition !== false} />;
}
