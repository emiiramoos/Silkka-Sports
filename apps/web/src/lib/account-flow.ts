const tokenPattern = /^[0-9a-f]{64}$/;
const invitationKey = "silkka.invitation";
const registrationKey = "silkka.registration";
const planKey = "silkka.signup-plan";
// Un día basta para confirmar el correo; después se abre otra vez el link que le mandaron.
const trialKey = "silkka.trial";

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
  clearTrial();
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
  clearTrial();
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

// L8 · Link de prueba gratis. El token va en el fragmento: no llega a los registros del servidor.
export function trialToken(hash: string) {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("t") ?? "";
  return tokenPattern.test(token) ? token : "";
}

export function trialPath(token: string) {
  return `/prueba#t=${token}`;
}

export function rememberTrial(token: string) {
  if (!tokenPattern.test(token)) return;
  clearInvitation();
  clearRegistration();
  clearPlan();
  localStorage.setItem(trialKey, `${Date.now()}:${token}`);
}

export function rememberedTrial() {
  const [at, token = ""] = (localStorage.getItem(trialKey) ?? "").split(":");
  if (Date.now() - Number(at) < 86400000 && tokenPattern.test(token)) return token;
  clearTrial();
  return "";
}

export function clearTrial() {
  localStorage.removeItem(trialKey);
}
