import { Link } from "react-router";
import { Card } from "@silkka/ui";

export function PreviewUnavailable() {
  return <section className="sk-container section sk-stack">
    <h1>Esta pantalla requiere la app conectada</h1>
    <Link to="/inicio">Ver los espacios de demostración</Link>
  </section>;
}

export function PreviewAccount() {
  return <section className="sk-container section sk-stack">
    <h1>Mi cuenta</h1>
    <Card title="Cuenta de demostración">
      <p>demo@example.invalid</p>
      <Link to="/inicio">Cambiar de espacio</Link>
    </Card>
  </section>;
}

export function PreviewDirectory() {
  return <section className="sk-container section sk-stack">
    <h1>Ligas públicas</h1>
    <Card title="Liga Apertura Ficticia">
      <p>Jornada 6 · Club Cima Ficticio 2 – 1 Club Brisa Ficticio</p>
      <Link to="/como-funciona#aficionado">Conoce el portal de una liga</Link>
    </Card>
  </section>;
}
