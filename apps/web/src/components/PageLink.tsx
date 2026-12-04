import { useSyncExternalStore, type ComponentProps } from "react";
import { Link, NavLink } from "react-router";

const preference = matchMedia("(prefers-reduced-motion: reduce)");
const subscribe = (notify: () => void) => {
  preference.addEventListener("change", notify);
  return () => preference.removeEventListener("change", notify);
};
const canAnimate = () => !preference.matches && typeof document.startViewTransition === "function";

export function PageLink(props: ComponentProps<typeof Link>) {
  const motion = useSyncExternalStore(subscribe, canAnimate);
  return <Link {...props} viewTransition={motion && props.viewTransition !== false} />;
}

export function PageNavLink(props: ComponentProps<typeof NavLink>) {
  const motion = useSyncExternalStore(subscribe, canAnimate);
  return <NavLink {...props} viewTransition={motion && props.viewTransition !== false} />;
}
