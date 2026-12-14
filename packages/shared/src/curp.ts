const format = /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;
const alphabet = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

export function normalizeCurp(input: string): string {
  return input.replace(/\s/g, "").toUpperCase();
}

export function parseCurp(input: string):
  | { ok: true; birthdate: string; sex: "H" | "M" | "X"; state: string }
  | { ok: false; reason: string } {
  const curp = normalizeCurp(input);
  if (!format.test(curp)) return { ok: false, reason: "Revisa los 18 caracteres del CURP." };
  const century = /\d/.test(curp[16]!) ? "19" : "20";
  const birthdate = century + curp.slice(4, 6) + "-" + curp.slice(6, 8) + "-" + curp.slice(8, 10);
  const date = new Date(birthdate + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthdate)
    return { ok: false, reason: "La fecha de nacimiento del CURP no existe." };
  if (birthdate > new Date().toISOString().slice(0, 10))
    return { ok: false, reason: "La fecha de nacimiento del CURP es futura." };
  const sum = [...curp.slice(0, 17)].reduce((n, char, i) => n + alphabet.indexOf(char) * (18 - i), 0);
  if ((10 - sum % 10) % 10 !== Number(curp[17]))
    return { ok: false, reason: "El dígito verificador del CURP es incorrecto." };
  return { ok: true, birthdate, sex: curp[10] as "H" | "M" | "X", state: curp.slice(11, 13) };
}

export function maskCurp(input: string): string {
  const curp = normalizeCurp(input);
  return curp.slice(0, 4) + "*".repeat(12) + curp.slice(-2);
}
