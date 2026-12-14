import { afterEach, expect, it, vi } from "vitest";
import { clearRegistration, registrationPath, rememberInvitation, rememberedInvitation, rememberRegistration, rememberedRegistration } from "./account-flow.ts";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("retoma el link de equipo tras confirmar correo y respeta el último flujo elegido", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, value: string) => store.set(k, value), removeItem: (k: string) => store.delete(k) });
  vi.useFakeTimers();
  const token = "ab".repeat(32);
  rememberInvitation("cd".repeat(32));
  rememberRegistration(token);
  expect(rememberedInvitation()).toBe("");
  expect(registrationPath(rememberedRegistration())).toBe("/inscripcion#t=" + token);
  clearRegistration();
  expect(rememberedRegistration()).toBe("");
  rememberRegistration(token);
  rememberInvitation("cd".repeat(32));
  expect(rememberedRegistration()).toBe("");
  rememberRegistration(token);
  vi.setSystemTime(Date.now() + 31 * 86400000);
  expect(rememberedRegistration()).toBe("");
});
