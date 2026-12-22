import type { ReactNode } from "react";
import { useSession } from "../../lib/session.tsx";
import { MotionControl, StageVideo } from "./Stage.tsx";
import "./access.css";

// El marco vive en las rutas públicas. Los formularios también se usan dentro de Mi cuenta.
export function AccessStage({ children, guestOnly }: { children: ReactNode; guestOnly?: boolean }) {
  const { session } = useSession();
  if (guestOnly && session) return children;
  return <div className="night access-stage">
    <div className="access-scene">
      <StageVideo name="tunel" />
      <MotionControl />
    </div>
    <div className="access-content">{children}</div>
  </div>;
}
