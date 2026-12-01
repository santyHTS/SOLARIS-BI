import { describe, expect, it } from "vitest";
import { traducir } from "./espanol";
import { comoTexto, explicarMedida } from "./explicacion";
import { formatoDe, formulaDe, nombreDe, queFalta, recetaDe, recetaVacia, type Receta, type Termino } from "./receta";

const suma = (campo: string, extra: Partial<Extract<Termino, { tipo: "agregado" }>> = {}): Termino =>
  ({ tipo: "agregado", agregacion: "suma", campo, condiciones: [], ignorar: [], ...extra });
const medida = (nombre: string): Termino => ({ tipo: "medida", nombre, condiciones: [], ignorar: [] });
const numero = (texto: string): Termino => ({ tipo: "valor", valor: { tipo: "dato", texto, numero: true } });

/** La fórmula sale de lo elegido y, al leerla, vuelve a dar lo mismo. */
function idaYVuelta(r: Receta, formula: string, parametros: string[] = []) {
  expect(formulaDe(r)).toBe(formula);
  expect(recetaDe(formula, parametros)).toEqual(r);
}

describe("constructor de medidas", () => {
  it("una suma de un campo, con las comillas que hagan falta", () => {
    idaYVuelta({ forma: "calculo", partes: [suma("Roles[Id]")], operadores: [] }, "suma(Roles[Id])");
    idaYVuelta({ forma: "calculo", partes: [suma("Mis Ventas[Importe]")], operadores: [] }, "suma('Mis Ventas'[Importe])");
    idaYVuelta({ forma: "calculo", partes: [{ tipo: "agregado", agregacion: "filas", campo: "Ventas", condiciones: [], ignorar: [] }], operadores: [] }, "filas(Ventas)");
  });

  it("con condiciones («solo donde») de igual, mayor, uno de y un parámetro, y sin filtrar por una tabla", () => {
    const t = suma("Ventas[Importe]", {
      condiciones: [
        { campo: "Agentes[Equipo]", op: "=", valores: [{ tipo: "dato", texto: "Norte", numero: false }] },
        { campo: "Ventas[Importe]", op: ">", valores: [{ tipo: "parametro", nombre: "Corte" }] },
        { campo: "Ventas[Canal]", op: "en", valores: [{ tipo: "dato", texto: "Web", numero: false }, { tipo: "dato", texto: "Tienda", numero: false }] },
      ],
      ignorar: ["Calendario"],
    });
    idaYVuelta({ forma: "calculo", partes: [t], operadores: [] },
      `suma(Ventas[Importe], Agentes[Equipo] = "Norte", Ventas[Importe] > [Corte], Ventas[Canal] en {"Web", "Tienda"}, sin_filtrar(Calendario))`, ["Corte"]);
  });

  it("une cálculos de izquierda a derecha, con los paréntesis donde hacen falta", () => {
    idaYVuelta({ forma: "calculo", partes: [suma("V[A]"), medida("Meta")], operadores: ["/"] }, "suma(V[A]) / [Meta]");
    idaYVuelta({ forma: "calculo", partes: [suma("V[A]"), suma("V[B]"), numero("100")], operadores: ["+", "*"] }, "(suma(V[A]) + suma(V[B])) * 100");
    idaYVuelta({ forma: "calculo", partes: [medida("Ventas"), numero("0.21"), medida("Coste")], operadores: ["*", "-"] }, "[Ventas] * 0.21 - [Coste]");
  });

  it("«Si… entonces… si no…» con un parámetro", () => {
    idaYVuelta({ forma: "si", a: medida("Cumplimiento"), op: ">=", b: { tipo: "valor", valor: { tipo: "parametro", nombre: "Meta" } }, entonces: medida("Bonus"), sino: numero("0") },
      "si([Cumplimiento] >= [Meta], [Bonus], 0)", ["Meta"]);
  });

  it("no da fórmula mientras falte algo, y dice qué", () => {
    expect(formulaDe(recetaVacia())).toBeNull();
    expect(queFalta(recetaVacia())).toBe("Elige el campo.");
    const sinValor: Receta = { forma: "calculo", partes: [suma("V[A]", { condiciones: [{ campo: "V[B]", op: "=", valores: [] }] })], operadores: [] };
    expect(formulaDe(sinValor)).toBeNull();
    expect(queFalta(sinValor)).toMatch(/condición/);
    expect(formulaDe({ forma: "calculo", partes: [numero("1,5")], operadores: [] })).toBeNull();
  });

  it("una fórmula con otra forma se deja para editarla a mano", () => {
    expect(recetaDe("suma(V[A]) + suma(V[B]) * 2")).toBeNull();
    expect(recetaDe("redondear(suma(V[A]), 2)")).toBeNull();
    expect(recetaDe("")).toEqual(recetaVacia());
  });

  it("sugiere nombre y formato", () => {
    expect(nombreDe({ forma: "calculo", partes: [suma("Roles[Id]")], operadores: [] })).toBe("Suma de Id");
    expect(nombreDe({ forma: "calculo", partes: [medida("Importe"), medida("Meta")], operadores: ["/"] })).toBe("Importe entre Meta");
    expect(formatoDe({ forma: "calculo", partes: [{ tipo: "agregado", agregacion: "distintos", campo: "V[C]", condiciones: [], ignorar: [] }], operadores: [] })).toBe("entero");
  });

  it("las medidas escritas antes en DAX se leen igual y se pasan a español", () => {
    expect(recetaDe("DIVIDE(SUM(V[A]), [Meta])")).toEqual({ forma: "calculo", partes: [suma("V[A]"), medida("Meta")], operadores: ["/"] });
    expect(recetaDe(`CALCULATE(SUM(V[A]), V[Zona] = "Norte")`)).toEqual(recetaDe(`suma(V[A], V[Zona] = "Norte")`));
    expect(traducir(`CALCULATE(SUM('Mis Ventas'[Importe]), V[Zona] IN {"Norte"}, ALL(V)) / COUNTROWS(V)`))
      .toBe(`calcular(suma('Mis Ventas'[Importe]), V[Zona] en {"Norte"}, sin_filtrar(V)) / filas(V)`);
    expect(traducir(`IF([A] > 0 AND NOT ISBLANK([B]), TRUE, FALSE)`)).toBe(`si([A] > 0 y no es_vacio([B]), verdadero, falso)`);
    // Un campo o una medida que se llamen como una función no cambian.
    expect(traducir(`SUM(SUM[IF]) + [SUM]`)).toBe(`suma(SUM[IF]) + [SUM]`);
  });

  it("explica las fórmulas en español: mayúsculas y tildes dan igual", () => {
    expect(comoTexto(explicarMedida("Suma(V[A]) / MÍNIMO(V[B])")!.piezas)).toBe("Suma de A ÷ Mínimo de B");
    expect(comoTexto(explicarMedida(`suma(V[A], V[Zona] = "Norte")`)!.piezas)).toBe("Suma de A (solo donde Zona = «Norte»)");
    expect(explicarMedida("Y[Columna] > 0")).not.toBeNull(); // «Y» pegada al corchete es una tabla, no la palabra «y»
  });

  it("la explicación enseña los parámetros como parámetros", () => {
    const e = explicarMedida("[Importe] * [Factor]", ["Factor"]);
    expect(e?.piezas.map(p => p.tipo)).toEqual(["medida", "op", "parametro"]);
  });
});
