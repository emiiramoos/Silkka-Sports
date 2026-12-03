import { useCallback, useEffect, useState, type DependencyList } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Hook mínimo para cargar datos (evita dependencias extra en el MVP). */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    run()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [run, tick]);

  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

type SbResult = { data: unknown; error: { message: string } | null };

/** Lanza si la respuesta de Supabase trae error; garantiza datos no nulos. */
export function must<R extends SbResult>(res: R): NonNullable<R["data"]> {
  if (res.error) throw new Error(res.error.message);
  if (res.data === null || res.data === undefined) throw new Error("Registro no encontrado");
  return res.data as NonNullable<R["data"]>;
}

/** Como must(), pero permite "no encontrado" (null) para maybeSingle(). */
export function maybe<R extends SbResult>(res: R): R["data"] {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
