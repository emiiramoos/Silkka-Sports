import { describe, expect, it } from "vitest";
import {
  extractNickname, headerField, parseBirthdate, parseJersey, parsePlayerRows, parsePosition, reviewConflicts, splitFullName, tidyName,
} from "./player-import.ts";
import { decodeText, parseCsv, readSpreadsheet, readXlsx } from "./spreadsheet.ts";

const today = new Date("2026-12-07T12:00:00Z");

describe("encabezados", () => {
  it("reconoce variantes comunes en español", () => {
    expect(headerField("Nombre(s)")).toBe("first_name");
    expect(headerField("APELLIDO PATERNO")).toBe("last_name");
    expect(headerField("Apellido Materno")).toBe("last_name_2");
    expect(headerField("Nombre completo")).toBe("full_name");
    expect(headerField("Jugador")).toBe("full_name");
    expect(headerField("#")).toBe("jersey_number");
    expect(headerField("No.")).toBe("jersey_number");
    expect(headerField("N°")).toBe("jersey_number");
    expect(headerField("Núm. de playera")).toBe("jersey_number");
    expect(headerField("Dorsal")).toBe("jersey_number");
    expect(headerField("Apodo")).toBe("sport_name");
    expect(headerField("Alias / Sobrenombre")).toBe("sport_name");
    expect(headerField("Nombre en playera")).toBe("sport_name");
    expect(headerField("Fecha de Nac.")).toBe("birthdate");
    expect(headerField("Posición")).toBe("position");
    expect(headerField("Cel / WhatsApp")).toBe("phone");
    expect(headerField("Correo electrónico")).toBe("email");
    expect(headerField("Equipo")).toBe("team");
    expect(headerField("Observaciones")).toBeUndefined();
  });
});

describe("nombres y apodos", () => {
  it("extrae apodos entre comillas, paréntesis o con alias", () => {
    expect(extractNickname('Juan "El Chapo" Pérez')).toEqual({ name: "Juan Pérez", nickname: "El Chapo" });
    expect(extractNickname("Juan “Chicharito” Hernández")).toEqual({ name: "Juan Hernández", nickname: "Chicharito" });
    expect(extractNickname("Luis Pérez (Chepo)")).toEqual({ name: "Luis Pérez", nickname: "Chepo" });
    expect(extractNickname("Mario López alias El Toro")).toEqual({ name: "Mario López", nickname: "El Toro" });
    expect(extractNickname("Sean O'Connor")).toEqual({ name: "Sean O'Connor", nickname: "" });
  });

  it("separa nombre completo con la convención mexicana", () => {
    expect(splitFullName("Juan Pérez")).toMatchObject({ first_name: "Juan", last_name: "Pérez" });
    expect(splitFullName("Juan Pérez López")).toMatchObject({ first_name: "Juan", last_name: "Pérez López" });
    expect(splitFullName("José Luis Hernández")).toMatchObject({ first_name: "José Luis", last_name: "Hernández" });
    expect(splitFullName("José Luis Hernández García")).toMatchObject({ first_name: "José Luis", last_name: "Hernández García" });
    expect(splitFullName("María de la Luz Ramírez Soto")).toMatchObject({ first_name: "María de la Luz", last_name: "Ramírez Soto" });
    expect(splitFullName("Juan de la Cruz Pérez")).toMatchObject({ first_name: "Juan", last_name: "de la Cruz Pérez" });
    expect(splitFullName("Pérez López, Juan Carlos")).toMatchObject({ first_name: "Juan Carlos", last_name: "Pérez López" });
    expect(splitFullName('JUAN "EL CHAPO" PEREZ LOPEZ')).toEqual({ first_name: "Juan", last_name: "Perez Lopez", nickname: "EL CHAPO" });
  });

  it("ordena mayúsculas sin tocar nombres ya escritos con cuidado", () => {
    expect(tidyName("MARÍA DE LOS ÁNGELES")).toBe("María de los Ángeles");
    expect(tidyName("ana sofía ruiz-díaz")).toBe("Ana Sofía Ruiz-Díaz");
    expect(tidyName("McKenzie DeLuca")).toBe("McKenzie DeLuca");
  });
});

describe("valores", () => {
  it("interpreta números de playera", () => {
    expect(parseJersey("10")).toBe(10);
    expect(parseJersey("#7")).toBe(7);
    expect(parseJersey("No. 9")).toBe(9);
    expect(parseJersey("23.0")).toBe(23);
    expect(parseJersey("")).toBeNull();
    expect(parseJersey("100")).toBeUndefined();
    expect(parseJersey("diez")).toBeUndefined();
  });

  it("interpreta fechas mexicanas, ISO, texto y seriales de Excel", () => {
    expect(parseBirthdate("03/04/1998", today)).toBe("1998-04-03");
    expect(parseBirthdate("3-4-98", today)).toBe("1998-04-03");
    expect(parseBirthdate("15/08/10", today)).toBe("2010-08-15");
    expect(parseBirthdate("1998-04-03", today)).toBe("1998-04-03");
    expect(parseBirthdate("3 de abril de 1998", today)).toBe("1998-04-03");
    expect(parseBirthdate("35888", today)).toBe("1998-04-03");
    expect(parseBirthdate("31/02/1998", today)).toBeUndefined();
    expect(parseBirthdate("01/01/2030", today)).toBeUndefined();
    expect(parseBirthdate("", today)).toBeNull();
  });

  it("interpreta posiciones", () => {
    expect(parsePosition("Portero")).toBe("POR");
    expect(parsePosition("lateral derecho")).toBe("DEF");
    expect(parsePosition("Medio de contención")).toBe("MED");
    expect(parsePosition("DEL")).toBe("DEL");
    expect(parsePosition("")).toBeNull();
    expect(parsePosition("utilero")).toBeUndefined();
  });
});

describe("archivo completo", () => {
  it("detecta columnas separadas con encabezado en otra fila", () => {
    const rows = [
      ["Liga Ficticia de los Sábados"],
      [""],
      ["No.", "Nombre(s)", "Apellido paterno", "Apellido materno", "Apodo", "Fecha de nacimiento"],
      ["10", "JUAN CARLOS", "PÉREZ", "LÓPEZ", "El Chapo", "03/04/1998"],
      ["1", "Iker", "Ficticio", "", "", "31/31/2000"],
      ["", "", "", "", "", ""],
      ["abc", "Leo", "", "", "", ""],
    ];
    const result = parsePlayerRows(rows, today);
    expect(result.headerRow).toBe(3);
    expect(result.columns).toMatchObject({ jersey_number: 0, first_name: 1, last_name: 2, last_name_2: 3, sport_name: 4, birthdate: 5 });
    expect(result.players).toHaveLength(3);
    expect(result.players[0]).toMatchObject({
      row: 4, first_name: "Juan Carlos", last_name: "Pérez López", sport_name: "El Chapo", jersey_number: 10, birthdate: "1998-04-03", errors: [],
    });
    expect(result.players[1]!.warnings[0]).toMatch(/No entendimos la fecha/);
    expect(result.players[2]!.errors).toEqual(expect.arrayContaining(["Falta el apellido", expect.stringMatching(/Número inválido/)]));
  });

  it("separa nombre completo y apodos de una sola columna", () => {
    const result = parsePlayerRows([
      ["#", "Jugador", "Posición"],
      ["9", 'Raúl "Tanque" Jiménez Ficticio', "Delantero"],
      ["5", "Hernández Soto, José Luis", "Defensa"],
    ], today);
    expect(result.players.map((p) => [p.first_name, p.last_name, p.sport_name, p.position, p.split])).toEqual([
      ["Raúl", "Jiménez Ficticio", "Tanque", "DEL", true],
      ["José Luis", "Hernández Soto", "", "DEF", true],
    ]);
  });

  it("trata una columna 'Nombre' sin apellidos como nombre completo", () => {
    const result = parsePlayerRows([["Nombre", "Número"], ["Ana Sofía Ruiz Ficticia", "8"]], today);
    expect(result.players[0]).toMatchObject({ first_name: "Ana Sofía", last_name: "Ruiz Ficticia", jersey_number: 8 });
  });

  it("adivina columnas sin encabezados", () => {
    const result = parsePlayerRows([["7", "Mateo Ficticio Uno"], ["11", "Leo Ficticio Dos"]], today);
    expect(result.headerRow).toBeNull();
    expect(result.players.map((p) => [p.jersey_number, p.first_name, p.last_name])).toEqual([[7, "Mateo", "Ficticio Uno"], [11, "Leo", "Ficticio Dos"]]);
  });

  it("señala repetidos y números ocupados por equipo", () => {
    const players = [
      { team_id: "a", first_name: "Mateo", last_name: "Uno", jersey_number: 9 },
      { team_id: "a", first_name: "Iker", last_name: "Dos", jersey_number: 9 },
      { team_id: "a", first_name: "mateo", last_name: "uno", jersey_number: 3 },
      { team_id: "b", first_name: "Leo", last_name: "Tres", jersey_number: 1 },
      { team_id: "b", first_name: "Ya", last_name: "Existe", jersey_number: 4 },
    ];
    const existing = [{ team_id: "b", first_name: "Ya", last_name: "Existe", jersey_number: 4 }, { team_id: "b", first_name: "Otro", last_name: "X", jersey_number: 1 }];
    const review = reviewConflicts(players, existing);
    expect(review[0]).toEqual({ errors: [], exists: false });
    expect(review[1]!.errors).toEqual(["El número 9 está repetido en el archivo"]);
    expect(review[2]!.errors).toEqual(["Jugador repetido en el archivo"]);
    expect(review[3]!.errors).toEqual(["El número 1 ya lo usa otro jugador del equipo"]);
    expect(review[4]).toEqual({ errors: [], exists: true });
  });
});

describe("lectura de hojas", () => {
  it("lee CSV con punto y coma, comillas y Windows-1252", () => {
    const bytes = new Uint8Array([...'Nombre;Apodo\r\n"Pérez, Juan";"El ""Chapo"""\r\n'].map((c) => c.charCodeAt(0)));
    const text = decodeText(bytes);
    expect(parseCsv(text)).toEqual([["Nombre", "Apodo"], ["Pérez, Juan", 'El "Chapo"']]);
    expect(parseCsv("﻿a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("lee la primera hoja de un .xlsx", async () => {
    const bytes = await zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="Plantilla" sheetId="1" r:id="rId3"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId3" Type="ws" Target="worksheets/sheet7.xml"/></Relationships>',
      "xl/sharedStrings.xml": "<sst><si><t>Nombre</t></si><si><t>Número</t></si><si><r><t>Pérez &amp; </t></r><r><t xml:space=\"preserve\">Hijo</t></r></si></sst>",
      "xl/worksheets/sheet7.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>'
        + '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"/><c r="C2"><v>10</v></c></row>'
        + '<row r="3"><c r="A3" t="inlineStr"><is><t>Ana</t></is></c></row></sheetData></worksheet>',
    });
    expect(await readXlsx(bytes)).toEqual([["Nombre", "", "Número"], ["Pérez & Hijo", "", "10"], ["Ana"]]);
    expect(await readSpreadsheet("plantilla.xlsx", bytes)).toHaveLength(3);
    await expect(readSpreadsheet("viejo.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(/\.xls/);
  });
});

/** Zip mínimo con entradas comprimidas (deflate) para las pruebas. */
async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const local: number[] = [];
  const central: number[] = [];
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  for (const [name, content] of Object.entries(files)) {
    const raw = encoder.encode(content);
    const data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const nameBytes = [...encoder.encode(name)];
    const offset = local.length;
    local.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(0),
      ...u32(data.length), ...u32(raw.length), ...u16(nameBytes.length), ...u16(0), ...nameBytes, ...data);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(0),
      ...u32(data.length), ...u32(raw.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset), ...nameBytes);
  }
  const count = Object.keys(files).length;
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(central.length), ...u32(local.length), ...u16(0)];
  return new Uint8Array([...local, ...central, ...end]);
}
