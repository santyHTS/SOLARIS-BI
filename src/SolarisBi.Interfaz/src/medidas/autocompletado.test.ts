import { describe, expect, it } from "vitest";
import { aplicar, colorear, contextoEn, llamadaEn, revisar, sugerencias, type Datos } from "./autocompletado";

const datos: Datos = {
  tablas: [
    { nombre: "Roles", columnas: [{ nombre: "Id", tipo: "VARCHAR" }, { nombre: "CreadoPor", tipo: "VARCHAR" }] },
    { nombre: "Rol Modulos", columnas: [{ nombre: "RolId", tipo: "VARCHAR" }, { nombre: "Orden", tipo: "BIGINT" }] },
  ],
  medidas: [{ nombre: "Total roles", expresion: "COUNTROWS(Roles)" }],
};
const en = (s: string, forzado = false) => contextoEn(s.replace("|", ""), s.indexOf("|"), forzado);

describe("colores de la fórmula", () => {
  it("distingue cálculos, campos, medidas, textos y números sin perder caracteres", () => {
    const f = `DIVIDE(COUNT(Roles[CreadoPor]), [Total roles], 0) & "x"`;
    const s = colorear(f);
    expect(s.map(x => x.texto).join("")).toBe(f);
    expect(s.filter(x => x.clase === "funcion").map(x => x.texto)).toEqual(["DIVIDE", "COUNT"]);
    expect(s.find(x => x.clase === "campo")?.texto).toBe("Roles[CreadoPor]");
    expect(s.find(x => x.clase === "medida")?.texto).toBe("[Total roles]");
    expect(s.find(x => x.clase === "numero")?.texto).toBe("0");
    expect(s.find(x => x.clase === "texto")?.texto).toBe('"x"');
    // En español (o en DAX) es una función; lo que no existe en ninguno de los dos, no.
    expect(colorear("suma(Roles[Id]) / filas(Roles)").filter(x => x.clase === "funcion").map(x => x.texto)).toEqual(["suma", "filas"]);
    expect(colorear("sumar(Roles[Id])")[0]).toEqual({ texto: "sumar", clase: "desconocida" });
    expect(colorear("[A] > 0 y [B] < 2").find(x => x.texto === "y")?.clase).toBe("operador");
    expect(colorear("'Rol Modulos'[Orden]")[0].clase).toBe("campo");
  });
});

describe("autocompletado", () => {
  it("al escribir el nombre propone funciones (en español), campos y medidas", () => {
    const ctx = en("dividir(co|")!;
    expect(ctx).toMatchObject({ tipo: "nombre", prefijo: "co" });
    const s = sugerencias(ctx, datos);
    expect(s.slice(0, 3).map(x => x.etiqueta)).toEqual(["concatenar", "contar", "contiene"]);
    const r = aplicar("dividir(co", ctx, s.find(x => x.etiqueta === "contar")!);
    expect(r).toEqual({ texto: "dividir(contar()", cursor: 15 });
  });

  it("dentro de Tabla[ propone sus columnas y se traga el corchete de cierre", () => {
    const ctx = en("COUNT(Roles[Cr|])")!;
    expect(ctx).toMatchObject({ tipo: "columna", tabla: "Roles", prefijo: "Cr" });
    const s = sugerencias(ctx, datos);
    expect(s.map(x => x.etiqueta)).toEqual(["Roles[CreadoPor]"]);
    expect(aplicar("COUNT(Roles[Cr])", ctx, s[0]).texto).toBe("COUNT(Roles[CreadoPor])");
  });

  it("las tablas con espacios van entre comillas y [ suelto propone medidas", () => {
    expect(sugerencias(en("SUM(rol|")!, datos).map(x => x.insertar)).toContain("'Rol Modulos'[Orden]");
    const m = en("DIVIDE([to|");
    expect(m).toMatchObject({ tipo: "medida", prefijo: "to" });
    expect(sugerencias(m!, datos)[0]).toMatchObject({ insertar: "[Total roles]", descripcion: "Número de filas de Roles" });
    expect(en(`IF(1, "co|`)).toBeNull();
    expect(en("SUM(|", true)).toMatchObject({ tipo: "nombre", prefijo: "" });
  });
});

describe("estructura y revisión", () => {
  it("dice en qué argumento de qué función está el cursor", () => {
    expect(llamadaEn("DIVIDE(SUM(Roles[Id]), |", 23)).toEqual({ funcion: "DIVIDE", argumento: 1 });
    expect(llamadaEn("DIVIDE(SUM(Roles[Id]|", 21)).toEqual({ funcion: "SUM", argumento: 0 });
    expect(llamadaEn("SUM(Roles[Id])", 14)).toBeNull();
  });

  it("explica lo que falta o sobra", () => {
    expect(revisar("divide(count(Roles[CreadoPor]),(")).toBe("Faltan 2 paréntesis «)» por cerrar.");
    expect(revisar("SUM(Roles[Id]")).toBe("Falta cerrar un paréntesis «)».");
    expect(revisar("SUM(Roles[Id)")).toBe("Falta cerrar el corchete «]».");
    expect(revisar("SUM(Roles[Id]) +")).toContain("incompleta");
    expect(revisar("sumar(Roles[Id])")).toBe("La función «sumar» no existe. ¿Querías decir suma?");
    expect(revisar("suma(Roles[Id]) / filas(Roles)")).toBeNull();
    expect(revisar("DIVIDE(SUM(Roles[Id]), COUNTROWS(Roles), 0)")).toBeNull();
  });
});
