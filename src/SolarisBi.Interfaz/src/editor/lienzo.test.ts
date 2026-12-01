import { describe, expect, it } from "vitest";
import type { Medida, Relacion } from "../api";
import { claseDe, nombresDeColor } from "../visuales/colores";
import { consultaDe, filtroCompleto } from "../visuales/consulta";
import { alcanza, filtrosQueAlcanzan } from "../visuales/pagina";
import { opcionesPorDefecto, type Opciones, type Visual } from "../visuales/tipos";
import { asistenteVacio, construirFormula, medidasDe, nombreSugerido, operandos, problemaNombre, referenciaCampo, usosDeMedida } from "./formulas";
import { formatoPorDefecto } from "./hoja";
import { cajaAlCambiarTipo, colocar, leerInforme, organizar, visualNuevo } from "./informe";
import type { Elemento } from "./pozos";
import {
  chocan, compactar, enPixeles, fluir, leerCaja, moverA, moverConTeclado, primerHueco, redimensionar, TAMANOS, type Caja, type Cajas,
} from "./rejilla";

const c = (x: number, y: number, w: number, h: number): Caja => ({ x, y, w, h });
const sinSolapes = (cajas: Cajas) => {
  const l = Object.values(cajas);
  return l.every((a, i) => l.every((b, j) => i === j || !chocan(a, b)));
};
const visual = (p: Partial<Visual>, o: Partial<Opciones> = {}): Visual => ({
  id: "v1", tipo: "columnas", titulo: "", caja: c(0, 0, 30, 46), categorias: [], serie: "", valores: [], lineas: [],
  opciones: { ...opcionesPorDefecto(), ...o }, ...p,
});

describe("tamaño inicial y colocación", () => {
  it("cada tipo aparece con su tamaño, sin tener que ajustarlo", () => {
    expect(visualNuevo("tarjeta").caja).toMatchObject({ w: 12, h: 17 });
    expect(visualNuevo("columnas").caja).toMatchObject({ w: 30, h: 46 });
    expect(visualNuevo("tabla").caja).toMatchObject({ w: 60, h: 66 });
  });
  it("el nuevo va al primer hueco libre: al lado si cabe y, si no, debajo", () => {
    let l: Visual[] = [];
    for (let i = 0; i < 3; i++) l = colocar(l, { ...visualNuevo("columnas"), id: `g${i}` });
    expect(l.map(v => [v.caja.x, v.caja.y])).toEqual([[0, 0], [30, 0], [0, 46]]);
    expect(primerHueco([c(0, 0, 60, 10)], 12, 5)).toEqual(c(0, 10, 12, 5));
  });
  it("los filtros no ocupan sitio en el lienzo", () => {
    const l = colocar([{ ...visualNuevo("segmentacion"), id: "f" }], { ...visualNuevo("columnas"), id: "g" });
    expect(l[1].caja).toMatchObject({ x: 0, y: 0 });
  });
  it("organizar quita los huecos sin cambiar los tamaños", () => {
    const l = organizar([visual({ id: "a", caja: c(40, 100, 20, 30) }), visual({ id: "b", caja: c(0, 300, 30, 40) })]);
    expect(l.map(v => v.caja)).toEqual([c(0, 0, 20, 30), c(20, 0, 30, 40)]);
    expect(fluir([{ id: "a", w: 40, h: 10 }, { id: "b", w: 30, h: 10 }]).b).toEqual(c(0, 10, 30, 10));
  });
  it("al cambiar de tipo, un tamaño sin tocar pasa al del tipo nuevo; uno personalizado se respeta", () => {
    expect(cajaAlCambiarTipo(visual({}), "tabla")).toMatchObject({ w: 60, h: 66 });
    expect(cajaAlCambiarTipo(visual({ caja: c(10, 5, 25, 50) }), "lineas")).toMatchObject({ x: 10, w: 25, h: 50 });
    expect(cajaAlCambiarTipo(visual({ caja: c(50, 0, 10, 20) }), "tabla").w).toBe(TAMANOS.tabla.minW);
  });
});

describe("mover y redimensionar", () => {
  it("nunca quedan visuales pisados y los huecos de arriba se cierran", () => {
    const r = compactar({ a: c(0, 0, 30, 20), b: c(0, 5, 30, 20), d: c(30, 80, 30, 10) });
    expect(sinSolapes(r)).toBe(true);
    expect(r.b.y).toBe(20);
    expect(r.d.y).toBe(0);
  });
  it("arrastrar uno sobre otro intercambia sus sitios al pasar de la mitad", () => {
    const base = { a: c(0, 0, 60, 20), b: c(0, 20, 60, 40) };
    expect(compactar({ ...base, b: c(0, 5, 60, 40) }, "b")).toEqual({ b: c(0, 0, 60, 40), a: c(0, 40, 60, 20) });
    expect(compactar({ ...base, a: c(0, 45, 60, 20) }, "a")).toEqual({ b: c(0, 0, 60, 40), a: c(0, 40, 60, 20) });
    expect(compactar({ ...base, a: c(0, 25, 60, 20) }, "a")).toEqual({ a: c(0, 0, 60, 20), b: c(0, 20, 60, 40) });
  });
  it("soltar sobre otro del mismo tamaño intercambia sus sitios, también en la misma fila", () => {
    const fila = { a: c(0, 0, 12, 17), b: c(12, 0, 12, 17), d: c(24, 0, 12, 17) };
    expect(moverA(fila, "d", c(2, 1, 12, 17))).toEqual({ d: c(0, 0, 12, 17), b: c(12, 0, 12, 17), a: c(24, 0, 12, 17) });
    const distinto = moverA({ a: c(0, 0, 30, 20), b: c(30, 0, 30, 40) }, "a", c(30, 0, 30, 20));
    expect(distinto).toEqual({ a: c(30, 0, 30, 20), b: c(30, 20, 30, 40) });
  });
  it("al agrandar, lo que estorba baja", () => {
    const r = compactar({ a: c(0, 0, 40, 20), b: c(30, 0, 30, 20) }, "a");
    expect(r).toEqual({ a: c(0, 0, 40, 20), b: c(30, 20, 30, 20) });
  });
  it("cada tirador mueve solo su lado: el contrario se queda quieto", () => {
    const o = c(20, 10, 20, 40);
    expect(redimensionar(o, "e", 10, 99, "columnas", false)).toEqual(c(20, 10, 30, 40));
    expect(redimensionar(o, "o", -5, 0, "columnas", false)).toEqual(c(15, 10, 25, 40));
    expect(redimensionar(o, "n", 0, -4, "columnas", false)).toEqual(c(20, 6, 20, 44));
    expect(redimensionar(o, "se", 4, 6, "columnas", false)).toEqual(c(20, 10, 24, 46));
    expect(redimensionar(o, "no", 2, 3, "columnas", false)).toEqual(c(22, 13, 18, 37));
  });
  it("respeta el mínimo de cada tipo y no se sale de la página", () => {
    const o = c(20, 10, 20, 40);
    expect(redimensionar(o, "se", -100, -100, "columnas", false)).toEqual(c(20, 10, 12, 22));
    expect(redimensionar(o, "e", 100, 0, "columnas", false).w).toBe(40);
    expect(redimensionar(o, "o", -100, 0, "columnas", false)).toEqual(c(0, 10, 40, 40));
  });
  it("con la proporción fijada, ancho y alto cambian a la vez", () => {
    const o = c(0, 0, 20, 40);
    expect(redimensionar(o, "e", 10, 0, "columnas", true)).toMatchObject({ w: 30, h: 60 });
    expect(redimensionar(o, "s", 0, 20, "columnas", true)).toMatchObject({ w: 30, h: 60 });
    const tope = redimensionar(o, "se", 100, 0, "columnas", true);
    expect(tope.w).toBe(60);
    expect(tope.h / tope.w).toBeCloseTo(2, 1);
  });
  it("con el teclado se cambia el sitio con el vecino", () => {
    const base = { a: c(0, 0, 60, 20), b: c(0, 20, 60, 40) };
    expect(moverConTeclado(base, "b", "ArrowUp").b.y).toBe(0);
    expect(moverConTeclado(base, "a", "ArrowDown").a.y).toBe(40);
    expect(moverConTeclado(base, "a", "ArrowUp")).toBe(base);
    expect(moverConTeclado({ a: c(5, 0, 10, 10) }, "a", "ArrowRight").a.x).toBe(6);
  });
  it("una caja guardada que no es válida se ignora", () => {
    expect(leerCaja({ x: 0, y: 0, w: 61, h: 10 })).toBeNull();
    expect(leerCaja({ x: 50, y: 0, w: 20, h: 10 })).toBeNull();
    expect(leerCaja({ x: 0.5, y: 0, w: 20, h: 10 })).toBeNull();
    expect(enPixeles(c(30, 10, 30, 20), 10)).toEqual({ left: 305, top: 80, width: 290, height: 150 });
  });
});

describe("informes anteriores a la rejilla", () => {
  it("se colocan como se veían: las tarjetas arriba y debajo el resto, respetando la fila completa", () => {
    const [p] = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [
      { id: "f", tipo: "segmentacion" }, { id: "g", tipo: "columnas", ancho: 1 }, { id: "t", tipo: "tabla", ancho: 2 }, { id: "k", tipo: "tarjeta", ancho: 1 },
    ] }] }).paginas;
    const caja = (id: string) => p.visuales.find(v => v.id === id)!.caja;
    expect(caja("k")).toMatchObject({ x: 0, y: 0, w: 60 });
    expect(caja("g")).toMatchObject({ x: 0, y: 17, w: 30 });
    expect(caja("t")).toMatchObject({ y: 63, w: 60 });
    expect(p.visuales.map(v => v.id)).toEqual(["f", "g", "t", "k"]);
  });
  it("cinco tarjetas caben en una fila con su tamaño inicial; la sexta llena la siguiente", () => {
    const visuales = Array.from({ length: 6 }, (_, i) => ({ id: `k${i}`, tipo: "tarjeta" }));
    const [p] = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales }] }).paginas;
    expect(p.visuales.slice(0, 5).map(v => [v.caja.x, v.caja.y, v.caja.w])).toEqual([[0, 0, 12], [12, 0, 12], [24, 0, 12], [36, 0, 12], [48, 0, 12]]);
    expect(p.visuales[5].caja).toMatchObject({ x: 0, y: 17, w: 60 });
  });
  it("las posiciones guardadas se conservan", () => {
    const [p] = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [{ id: "g", tipo: "columnas", caja: { x: 10, y: 0, w: 22, h: 33 } }] }] }).paginas;
    expect(p.visuales[0].caja).toEqual({ x: 10, y: 0, w: 22, h: 33 });
  });
  it("los filtros y colores guardados con forma rara no rompen nada", () => {
    const [p] = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [{ id: "g", tipo: "columnas",
      opciones: { filtros: [{ campo: "L[a]", operador: "=", valores: [1, "b"] }, 7], colores: { A: 3, B: 99, C: "rojo" } } }] }] }).paginas;
    expect(p.visuales[0].opciones.filtros).toEqual([{ campo: "L[a]", operador: "=", valores: ["b"] }, { campo: "", operador: "en", valores: [] }]);
    expect(p.visuales[0].opciones.colores).toEqual({ A: 3 });
  });
});

describe("filtros y colores del gráfico", () => {
  it("un filtro a medias no se envía; completo, se suma a los de la página", () => {
    expect(filtroCompleto({ campo: "L[a]", operador: "en", valores: [] })).toBe(false);
    expect(filtroCompleto({ campo: "L[a]", operador: "entre", valores: ["1", ""] })).toBe(false);
    expect(filtroCompleto({ campo: "L[a]", operador: "vacio", valores: [] })).toBe(true);
    const v = visual({ categorias: ["L[mes]"], valores: ["T"] }, { filtros: [
      { campo: "L[a]", operador: "en", valores: ["x"] }, { campo: "", operador: "=", valores: ["y"] },
    ] });
    expect(consultaDe(v, [{ campo: "L[b]", operador: "=", valores: ["z"] }], [])!.filtros).toEqual([
      { campo: "L[b]", operador: "=", valores: ["z"] }, { campo: "L[a]", operador: "en", valores: ["x"] },
    ]);
  });
  it("el color elegido manda; si no, el que toca por posición", () => {
    expect(claseDe({ Norte: 7 }, "Norte", 0)).toBe("s7");
    expect(claseDe({}, "Sur", 13)).toBe("s1");
  });
  it("en un circular los nombres salen de mayor a menor, como se dibujan", () => {
    const res = {
      columnas: [{ nombre: "L[a]", tipo: "VARCHAR", rol: "dimension" }, { nombre: "T", tipo: "BIGINT", rol: "medida" }],
      filas: [["menor", 1], ["mayor", 9], ["cero", 0]], truncado: false, milisegundos: 1, deCache: false,
    };
    expect(nombresDeColor(visual({ tipo: "circular", valores: ["T"] }), res)).toEqual(["mayor", "menor"]);
    expect(nombresDeColor(visual({ tipo: "tabla" }), res)).toEqual([]);
  });
});

describe("filtros que pueden llegar a una lista", () => {
  const rel = (desde: string, hacia: string, extra: Partial<Relacion> = {}): Relacion => ({
    desdeTabla: desde, desdeColumna: "k", haciaTabla: hacia, haciaColumna: "k", cardinalidad: "muchos-uno", direccion: "simple", activa: true, ...extra,
  });
  const filtros = [{ campo: "Llamadas[skill]", operador: "en", valores: ["a"] }, { campo: "Agentes[team]", operador: "en", valores: ["b"] }];
  const relaciones = [rel("Llamadas", "Agentes")];

  it("la tabla del lado «uno» no se filtra desde la de hechos, pero sí al revés", () => {
    expect(filtrosQueAlcanzan(filtros, "Agentes[supervisor]", relaciones).map(f => f.campo)).toEqual(["Agentes[team]"]);
    expect(filtrosQueAlcanzan(filtros, "Llamadas[semana]", relaciones)).toHaveLength(2);
  });
  it("con la relación doble llega en los dos sentidos; inactiva, en ninguno", () => {
    expect(filtrosQueAlcanzan(filtros, "Agentes[supervisor]", [rel("Llamadas", "Agentes", { direccion: "doble" })])).toHaveLength(2);
    expect(filtrosQueAlcanzan(filtros, "Llamadas[semana]", [rel("Llamadas", "Agentes", { activa: false })]).map(f => f.campo)).toEqual(["Llamadas[skill]"]);
  });
  it("sigue cadenas de relaciones y no distingue mayúsculas ni comillas", () => {
    expect(alcanza([rel("Ventas", "Producto"), rel("Producto", "Familia")], "ventas", "FAMILIA")).toBe(true);
    expect(filtrosQueAlcanzan([{ campo: "'Mi tabla'[a]", operador: "en", valores: [] }], "Mi tabla[b]", [])).toHaveLength(1);
  });
});

describe("crear medidas", () => {
  const medidas: Medida[] = [
    { nombre: "Utilidad", expresion: "SUM(V[Utilidad])", formato: "numero" },
    { nombre: "Ventas", expresion: "SUM(V[Importe])", formato: "numero" },
    { nombre: "Margen", expresion: "DIVIDE([Utilidad], [Ventas])", formato: "porcentaje" },
  ];
  const elementos: Elemento[] = [{ clase: "campo", nombre: "V[Importe]", tipo: "DOUBLE" }, { clase: "campo", nombre: "V[zona]", tipo: "VARCHAR" }];
  const lista = operandos(medidas, elementos);

  it("una división se arma con dos medidas o columnas numéricas", () => {
    const a = { ...asistenteVacio(), operacion: "division" as const, numerador: "m:Utilidad", denominador: "m:Ventas" };
    expect(construirFormula(a, lista)).toBe("[Utilidad] / [Ventas]");
    expect(nombreSugerido(a, lista)).toBe("Utilidad entre Ventas");
    expect(construirFormula({ ...a, denominador: "c:V[Importe]" }, lista)).toBe("[Utilidad] / suma(V[Importe])");
    expect(construirFormula({ ...a, denominador: "" }, lista)).toBeNull();
    expect(lista.some(o => o.valor === "c:V[zona]")).toBe(false);
  });
  it("las demás operaciones usan su función en español, con comillas y corchetes bien puestos", () => {
    expect(construirFormula({ ...asistenteVacio(), columna: "V[Importe]" }, lista)).toBe("suma(V[Importe])");
    expect(construirFormula({ ...asistenteVacio(), operacion: "filas", tabla: "Mis ventas" }, lista)).toBe("filas('Mis ventas')");
    expect(referenciaCampo("L'a[col]x]")).toBe("'L''a'[col]]x]");
  });
  it("avisa de un nombre que no vale", () => {
    expect(problemaNombre("ventas", medidas, [])).toContain("Ya hay una medida");
    expect(problemaNombre("A[1]", medidas, [])).toContain("corchetes");
    expect(problemaNombre("v", medidas, ["V"])).toContain("tabla");
    expect(problemaNombre("Nueva", medidas, ["V"])).toBeNull();
  });
  it("sabe qué gráficos y qué medidas usan una medida", () => {
    const informe = { paginas: [{ id: "p", nombre: "A", formato: formatoPorDefecto(), visuales: [
      visual({ id: "a", valores: ["Ventas", "Margen"] }), visual({ id: "b", tipo: "tarjeta", valores: ["Margen"] }, { objetivo: "Ventas" }),
    ] }] };
    expect(usosDeMedida(informe, medidas, "Ventas")).toEqual({ graficos: 2, medidas: ["Margen"] });
    expect(medidasDe(informe.paginas[0].visuales[1]).map(m => `${m.pozo.clave}:${m.nombre}`)).toEqual(["valores:Margen", "objetivo:Ventas"]);
  });
});
