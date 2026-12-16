import { Link, useLocation, useNavigate } from "react-router";

/** El índice de React Router no cuenta las páginas externas anteriores a la app.
 * Un replace puede cambiar la key incluso si seguimos en la primera entrada. */
export function BackLink({ fallback, className = "stage-back" }: { fallback: string; className?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const internal = location.key !== "default" && window.history.state?.idx > 0;
  return <Link className={className} to={fallback} replace onClick={(event) => {
    if (!internal || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    void navigate(-1);
  }}>← Atrás</Link>;
}
