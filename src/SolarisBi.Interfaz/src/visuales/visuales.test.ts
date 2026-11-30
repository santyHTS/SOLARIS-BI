import { describe, expect, it } from "vitest";
import type { ResultadoConsulta } from "../api";
import { alternar, citar, consultaDe, estadoPunto, filtrosDeSeleccion, pivotar } from "./consulta";
import { esAditiva } from "./Contenido";
import { dominioConCero, lineal, marcas, treemap } from "./escalas";
import { formatear } from "./formato";
import { filtrosPara, lienzoVacio } from "./pagina";
import { nivelSemaforo } from "./Tabla";
import { opcionesPorDefecto, type Visual } from "./tipos";

const visual = (p: Partial<Visual>): Visual => ({
  id: "v1", tipo: "columnas", titulo: "", caja: { x: 0, y: 0, w: 30, h: 46 }, categorias: [], serie: "", valores: [], lineas: [], opciones: opcionesPorDefecto(), ...p,
});
const resultado = (dims: string[], meds: string[], filas: unknown[][], total?: unknown[]): ResultadoConsulta => ({
  columnas: [...dims.map(n => ({ nombre: n, tipo: "VARCHAR", rol: "dimension" })), ...meds.map(n => ({ nombre: n, tipo: "DOUBLE", rol: "medida" }))],
  filas, total: total ?? null, truncado: false, milisegundos: 1, deCache: false,
});

describe("selección cruzada", () => {
  const norte = [{ campo: "A[equipo]", valor: "Norte" }];
  const sur = [{ campo: "A[equipo]", valor: "Sur" }];

  it("pulsar selecciona y volver a pulsar quita", () => {
    const s = alternar(null, "v1", norte, false);
    expect(s).toEqual({ visualId: "v1", puntos: [norte] });
    expect(alternar(s, "v1", norte, false)).toBeNull();
  });
  it("con Ctrl suma valores del mismo campo en un solo filtro «en»", () => {
    const s = alternar(alternar(null, "v1", norte, false), "v1", sur, true);
    expect(filtrosDeSeleccion(s)).toEqual([{ campo: "A[equipo]", operador: "en", valores: ["Norte", "Sur"] }]);
  });
  it("sin Ctrl sustituye", () => {
    expect(alternar(alternar(null, "v1", norte, false), "v1", sur, false)!.puntos).toEqual([sur]);
  });
  it("no suma puntos de dos campos: el filtro por campos separados seleccionaría de más", () => {
    const a = [{ campo: "x", valor: "1" }, { campo: "y", valor: "a" }];
    const b = [{ campo: "x", valor: "2" }, { campo: "y", valor: "b" }];
    expect(alternar(alternar(null, "v1", a, false), "v1", b, true)!.puntos).toEqual([b]);
  });
  it("un valor vacío se filtra con «vacio» y no se combina", () => {
    const vacio = [{ campo: "A[equipo]", valor: null }];
    expect(filtrosDeSeleccion(alternar(null, "v1", vacio, false))).toEqual([{ campo: "A[equipo]", operador: "vacio", valores: [] }]);
    expect(alternar(alternar(null, "v1", norte, false), "v1", vacio, true)!.puntos).toEqual([vacio]);
  });
  it("solo el visual de origen resalta; en los demás nada se atenúa", () => {
    const s = alternar(null, "v1", norte, false);
    expect(estadoPunto(s, "v1", norte)).toBe("elegido");
    expect(estadoPunto(s, "v1", sur)).toBe("atenuado");
    expect(estadoPunto(s, "v2", sur)).toBe("");
  });
  it("el visual pulsado no se filtra a sí mismo; los demás sí, más las segmentaciones ajenas", () => {
    const e = {
      ...lienzoVacio(),
      visuales: [visual({ id: "v1" }), visual({ id: "s1", tipo: "segmentacion", categorias: ["P[cat]"] })],
      seleccion: alternar(null, "v1", norte, false), segmentos: { s1: ["Bebidas"] },
    };
    expect(filtrosPara("v1", e)).toEqual([{ campo: "P[cat]", operador: "en", valores: ["Bebidas"] }]);
    expect(filtrosPara("v2", e)).toHaveLength(2);
    expect(filtrosPara("s1", e)).toEqual([{ campo: "A[equipo]", operador: "en", valores: ["Norte"] }]);
  });
});

describe("consultas de los visuales", () => {
  it("sin campos no consulta", () => expect(consultaDe(visual({}), [], [])).toBeNull());
  it("profundizar cambia el nivel y filtra por lo recorrido", () => {
    const v = visual({ categorias: ["C[Año]", "C[Mes]"], valores: ["Importe"] });
    const q = consultaDe(v, [], [{ campo: "C[Año]", valor: "2026" }])!;
    expect(q.dimensiones).toEqual(["C[Mes]"]);
    expect(q.filtros).toEqual([{ campo: "C[Año]", operador: "en", valores: ["2026"] }]);
  });
  it("con leyenda usa categoría y serie y solo la primera medida", () => {
    const q = consultaDe(visual({ categorias: ["a"], serie: "b", valores: ["M1", "M2"] }), [], [])!;
    expect(q.dimensiones).toEqual(["a", "b"]);
    expect(q.medidas).toEqual([{ medida: "M1" }]);
  });
  it("la dispersión exige X e Y", () => {
    expect(consultaDe(visual({ tipo: "dispersion", categorias: ["a"], valores: ["X", "", "T"] }), [], [])).toBeNull();
    expect(consultaDe(visual({ tipo: "dispersion", categorias: ["a"], valores: ["X", "Y", ""] }), [], [])!.medidas).toHaveLength(2);
  });
  it("circular pide el total para saber si puede sumar", () => {
    expect(consultaDe(visual({ tipo: "circular", categorias: ["a"], valores: ["M"] }), [], [])!.totalGeneral).toBe(true);
  });
  it("cita las tablas con espacios en las expresiones", () => {
    expect(citar("Ventas[Fecha]")).toBe("Ventas[Fecha]");
    expect(citar("Mi tabla[Fecha]")).toBe("'Mi tabla'[Fecha]");
  });
});

describe("datos para dibujar", () => {
  it("pivota dos dimensiones en categorías y series, con huecos donde no hay dato", () => {
    const p = pivotar(resultado(["mes", "equipo"], ["M"], [["1", "Norte", 5], ["1", "Sur", 7], ["2", "Sur", 9]]), ["M"]);
    expect(p.categorias).toEqual(["1", "2"]);
    expect(p.series.map(s => [s.nombre, s.valores])).toEqual([["Norte", [5, null]], ["Sur", [7, 9]]]);
  });
  it("la serie vacía va al final para no cambiar los colores de las demás", () => {
    const p = pivotar(resultado(["mes", "equipo"], ["M"], [["1", null, 1], ["1", "Sur", 2], ["1", "Norte", 3]]), ["M"]);
    expect(p.series.map(s => s.nombre)).toEqual(["Norte", "Sur", "(vacío)"]);
  });
  it("limita a 12 series y dice cuántas faltan", () => {
    const filas = Array.from({ length: 15 }, (_, i) => ["c", `s${i}`, i]);
    const p = pivotar(resultado(["c", "s"], ["M"], filas), ["M"]);
    expect(p.series).toHaveLength(12);
    expect(p.seriesOmitidas).toBe(3);
  });
  it("distingue una medida sumable de una que no lo es", () => {
    expect(esAditiva(resultado(["e"], ["M"], [], ["Total", 970]), [700, 200, 70])).toBe(true);
    expect(esAditiva(resultado(["e"], ["Cumplimiento"], [], ["Total", 0.92]), [1, 0.57])).toBe(false);
  });
  it("las marcas son redondas y cubren el dominio", () => {
    const e = marcas(0, 970, 5);
    expect(e.valores).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(marcas(5, 5).max).toBeGreaterThanOrEqual(5);
    expect(marcas(-3, 7).min).toBeLessThanOrEqual(-3);
  });
  it("las barras siempre incluyen el cero", () => {
    expect(dominioConCero([5, null, 9])).toEqual([0, 9]);
    expect(dominioConCero([-4, -1])).toEqual([-4, 0]);
    expect(lineal(0, 10, 0, 100)(2.5)).toBe(25);
  });
  it("el treemap reparte el área en proporción y no se sale", () => {
    const valores = [50, 30, 12, 5, 3];
    const r = treemap(valores, { x: 0, y: 0, w: 400, h: 200 });
    r.forEach((c, i) => {
      expect(c.w * c.h).toBeCloseTo((valores[i] / 100) * 80000, 6);
      expect(c.x).toBeGreaterThanOrEqual(-1e-9);
      expect(c.x + c.w).toBeLessThanOrEqual(400 + 1e-6);
      expect(c.y + c.h).toBeLessThanOrEqual(200 + 1e-6);
    });
  });
  it("el semáforo respeta el sentido de la medida", () => {
    const n = [1, 2, 3, 4, 5, 6];
    expect(nivelSemaforo(6, n, "mayor")).toBe("bueno");
    expect(nivelSemaforo(6, n, "menor")).toBe("malo");
    expect(nivelSemaforo(1, n, "menor")).toBe("bueno");
    expect(nivelSemaforo(2, [2, 2, 2], "mayor")).toBeNull();
  });
  it("formatea en es-ES", () => {
    expect(formatear(0.4158, "porcentaje").replace(/\s/g, " ")).toBe("41,58 %");
    expect(formatear(1234567.5, "moneda")).toBe("1.234.567,50");
    expect(formatear(null)).toBe("");
  });
});
