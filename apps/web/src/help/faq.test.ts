import { describe, expect, it } from "vitest";
import { faq, searchFaq } from "./faq.ts";

describe("Ayuda local", () => {
  it("cada sugerencia abre su guía", () => {
    for (const item of faq) expect(searchFaq(item.question)?.id).toBe(item.id);
  });
  it.each([
    ["¿cómo armo un torneo?", "torneo"], ["como armo un tonreo", "torneo"],
    ["cúanto cuesta una categoria", "precio"], ["licensia", "licencia"], ["¿Cuánto cuesta un torneo?", "precio"],
    ["privasidad", "privacidad"], ["como creo mi liga", "liga"], ["menor de edad", "menores"],
    ["registro con curp", "curp"], ["condiciones de uso", "terminos"], ["limites del plan", "plan"],
    ["contactar a Silkka", "contacto"], ["cuándo vence mi licencia", "licencia"],
  ])("%s", (text, expected) => expect(searchFaq(text)?.id).toBe(expected));
  it("no devuelve una guía sin coincidencia ni interpola la consulta", () => {
    for (const text of ["", "¿cómo?", "astronomía", "clave secreta", "acta de deshabilitación", "clave de mi liga"]) expect(searchFaq(text)).toBeUndefined();
    expect(JSON.stringify(searchFaq("CURP ejemplo-ficticio"))).not.toContain("ejemplo-ficticio");
  });
});
