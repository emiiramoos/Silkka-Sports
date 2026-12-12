import { useLayoutEffect, useRef } from "react";

/** Desplaza el fondo del control seleccionado desde el centro del anterior.
 * El texto y el área de toque permanecen en su posición final. */
export function useActiveSlide<T extends HTMLElement>(selector: string) {
  const group = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const current = group.current?.querySelector<HTMLElement>(selector) ?? null;
    const old = previous.current;
    previous.current = current;
    if (old === current) return;
    old?.removeAttribute("data-slide");
    if (!current || !old?.isConnected || !matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const from = old.getBoundingClientRect();
    const to = current.getBoundingClientRect();
    if (!from.width || !to.width) return;
    current.style.setProperty("--slide-x", `${from.x - to.x + (from.width - to.width) / 2}px`);
    current.style.setProperty("--slide-y", `${from.y - to.y + (from.height - to.height) / 2}px`);
    current.setAttribute("data-slide", "");
  });
  return group;
}
