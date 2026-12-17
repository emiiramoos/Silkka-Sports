import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { DocumentBody, legalPages } from "./Legal.tsx";

const render = (body: string) => renderToStaticMarkup(<MemoryRouter><DocumentBody body={body} /></MemoryRouter>);

it("ofrece una ruta por documento de 4600 y enlaza el aviso integral desde el simplificado", () => {
  const sql = readFileSync(new URL("../../../../supabase/migrations/20261231004600_legal_package.sql", import.meta.url), "utf8");
  const docs = [...sql.matchAll(/\('([a-z_]+)', (\d+), '[^']+', \$doc\$([\s\S]*?)\$doc\$, now\(\), true\)/g)];
  expect(docs.map((d) => d[1]).sort()).toEqual(Object.keys(legalPages).sort());
  expect(new Set(Object.values(legalPages).map((d) => d.path)).size).toBe(docs.length);
  for (const [, kind, , body] of docs) {
    const html = render(body!);
    expect(html).toContain("<p>Borrador pendiente de revisión legal</p>");
    expect(html).toContain("<h2>En corto</h2>");
    expect(html).toContain("<ul><li>");
    expect(html).not.toContain("https://silkkasports.com/legal/");
    if (kind === "privacy_short") expect(html).toContain('href="/legal/privacidad"');
  }
});

it("escapa etiquetas y solo convierte direcciones propias conocidas en enlaces", () => {
  const html = render("### Subtítulo\nTexto anterior\n\n- <script>ficticio</script>\n- https://ejemplo.test/\n- privacidad@silkkasports.com.mx");
  expect(html).toContain("<h3>Subtítulo</h3><p>Texto anterior</p>");
  expect(html).toContain("&lt;script&gt;ficticio&lt;/script&gt;");
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain('href="mailto:privacidad@silkkasports.com.mx"');
});
