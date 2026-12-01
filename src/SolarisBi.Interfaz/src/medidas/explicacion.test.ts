import { describe, expect, it } from "vitest";
import { comoTexto, explicarMedida, fraseMedida } from "./explicacion";

const texto = (e: string) => { const r = explicarMedida(e); return r ? comoTexto(r.piezas) : null; };

describe("explicación sencilla de una medida", () => {
  it("una división con DIVIDE se lee como una división", () => {
    expect(texto("DIVIDE(SUM(Ventas[Importe]), SUM(Metas[Meta]), 0)")).toBe("Suma de Importe ÷ Suma de Meta (si el divisor es 0: 0)");
    expect(explicarMedida("DIVIDE(SUM(Ventas[Importe]), SUM(Metas[Meta]))")?.tipo).toBe("División");
  });

  it("agregaciones, recuentos y medidas citadas", () => {
    expect(texto("SUM(Ventas[Importe])")).toBe("Suma de Importe");
    expect(texto("COUNTROWS(Ventas)")).toBe("Número de filas de Ventas");
    expect(texto("DISTINCTCOUNT('Mis ventas'[agente id])")).toBe("Cantidad de valores distintos de agente id");
    expect(texto("DIVIDE([Importe], [Meta])")).toBe("Importe ÷ Meta");
  });

  it("filtros de CALCULATE y ALL en palabras", () => {
    expect(texto(`CALCULATE([Importe], Agentes[Equipo] = "Norte")`)).toBe("Importe (solo donde Equipo = «Norte»)");
    expect(texto("CALCULATE([Importe], ALL(Agentes))")).toBe("Importe (sin filtrar por Agentes)");
  });

  it("paréntesis solo cuando hacen falta y operadores legibles", () => {
    expect(texto("(SUM(A[x]) - SUM(A[y])) / SUM(A[x]) * 100")).toBe("(Suma de x − Suma de y) ÷ Suma de x × 100");
    expect(texto("IF([Importe] > 1000, 1, 0)")).toBe("Si Importe > 1000 → 1; si no → 0");
  });

  it("describe en una frase qué hace la medida", () => {
    expect(fraseMedida("DIVIDE(SUM(Ventas[Importe]), SUM(Metas[Meta]), 0)")).toBe("Divide suma de Importe entre suma de Meta; si el divisor es 0, devuelve 0.");
    expect(fraseMedida("SUM(Ventas[Importe])")).toBe("Suma todos los valores de Importe (tabla Ventas).");
    expect(fraseMedida("COUNTROWS(Roles)")).toBe("Cuenta las filas de la tabla Roles.");
    expect(fraseMedida(`CALCULATE([Importe], Agentes[Equipo] = "Norte")`)).toBe("Calcula Importe (solo donde Equipo = «Norte»).");
    expect(fraseMedida("DIVIDE(")).toBeNull();
  });

  it("si no se puede leer, no inventa nada", () => {
    expect(explicarMedida("SUM(Ventas[Importe]")).toBeNull();
  });
});
