import { expect, it } from "vitest";
import { readable } from "./useAsync.ts";

it.each([
  [new TypeError("Cannot read properties of null (reading 'id')"), "No pudimos mostrar esta información. Vuelve a cargar la página."],
  [new Error("TypeError: Failed to fetch"), "Sin conexión. Revisa tu internet e intenta de nuevo."],
  [new Error("Solo superadministradores"), "Solo superadministradores"],
])("no enseña errores técnicos: %s", (error, shown) => expect(readable(error)).toBe(shown));
