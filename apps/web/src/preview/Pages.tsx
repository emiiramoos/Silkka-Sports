import { Link } from "react-router";
import { DirectoryView } from "../components/site/DirectoryView.tsx";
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
  return <DirectoryView rows={[{
    name: "Liga Apertura Ficticia", organization: "Organización Ficticia Horizonte", city: null,
    categories: ["Libre · DEMO"], to: "/como-funciona#aficionado",
  }]} />;
}
