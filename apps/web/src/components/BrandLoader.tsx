/** Espera con el logo. No aparece si la pantalla carga en menos de un cuarto de segundo (ver .brand-loader). */
export function BrandLoader() {
  return <div className="brand-loader" role="status"><i aria-hidden="true" /><span className="sk-visually-hidden">Cargando…</span></div>;
}
