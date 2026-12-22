import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";
import { useSession } from "../../lib/session.tsx";
import { MotionControl, StageVideo } from "./Stage.tsx";
import "./access.css";

// El marco vive en las rutas públicas. Los formularios también se usan dentro de Mi cuenta.
export function AccessStage({ children, guestOnly }: { children: ReactNode; guestOnly?: boolean }) {
  const { session } = useSession();
  const { pathname, search } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  const previous = useRef(pathname + search);
  useEffect(() => {
    if (previous.current !== pathname + search) content.current?.querySelector("h1")?.focus();
    previous.current = pathname + search;
  }, [pathname, search]);
  if (guestOnly && session) return children;
  return <div className="night access-stage">
    <div className="access-scene">
      <StageVideo name="tunel" />
      <MotionControl />
    </div>
    <div ref={content} className="access-content">{children}</div>
  </div>;
}
