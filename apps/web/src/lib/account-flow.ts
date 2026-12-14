const tokenPattern = /^[0-9a-f]{64}$/;
const invitationKey = "silkka.invitation";
const registrationKey = "silkka.registration";
const planKey = "silkka.signup-plan";

export function invitationToken(value: string) {
  const input = value.trim();
  if (tokenPattern.test(input)) return input;
  try {
    const link = new URL(input, window.location.origin);
    const token = new URLSearchParams(link.hash.slice(1)).get("t") ?? "";
    return link.pathname === "/invitacion" && tokenPattern.test(token) ? token : "";
  } catch {
    return "";
  }
}

export function invitationPath(token: string) {
  return `/invitacion#t=${token}`;
}

// Permite continuar en otra pestaña del mismo navegador al confirmar el correo.
export function rememberInvitation(token: string) {
  clearRegistration();
  localStorage.setItem(invitationKey, `${Date.now()}:${token}`);
}

export function rememberedInvitation() {
  const [at, token = ""] = (localStorage.getItem(invitationKey) ?? "").split(":");
  if (Date.now() - Number(at) < 7 * 86400000 && tokenPattern.test(token)) return token;
  localStorage.removeItem(invitationKey);
  return "";
}

export function clearInvitation() {
  localStorage.removeItem(invitationKey);
}

export function rememberPlan(plan: string) {
  if (plan) localStorage.setItem(planKey, plan);
}

export function rememberedPlan() {
  return localStorage.getItem(planKey);
}

export function clearPlan() {
  localStorage.removeItem(planKey);
}

export function registrationPath(token: string) {
  return `/inscripcion#t=${encodeURIComponent(token)}`;
}

export function rememberRegistration(token: string) {
  if (!tokenPattern.test(token)) return;
  clearInvitation();
  clearPlan();
  localStorage.setItem(registrationKey, `${Date.now()}:${token}`);
}

export function rememberedRegistration() {
  const [at, token = ""] = (localStorage.getItem(registrationKey) ?? "").split(":");
  if (Date.now() - Number(at) < 30 * 86400000 && tokenPattern.test(token)) return token;
  clearRegistration();
  return "";
}

export function clearRegistration() {
  localStorage.removeItem(registrationKey);
}
