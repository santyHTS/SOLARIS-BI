import type { ConsultaModelo, FiltroConsulta, ResultadoConsulta } from "../api";
import type { FiltroVisual, PasoExploracion, Seleccion, Valor, Visual } from "./tipos";

export const claveValor = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export function filtroDe(campo: string, valores: (string | null)[]): FiltroConsulta {
  return valores.length === 1 && valores[0] === null
    ? { campo, operador: "vacio", valores: [] }
    : { campo, operador: "en", valores: valores.filter((v): v is string => v !== null) };
}

/** La selección como filtros: por cada campo, los valores pulsados. */
export function filtrosDeSeleccion(s: Seleccion): FiltroConsulta[] {
  if (!s) return [];
  const porCampo = new Map<string, Set<string | null>>();
  for (const p of s.puntos)
    for (const v of p) {
      if (!porCampo.has(v.campo)) porCampo.set(v.campo, new Set());
      porCampo.get(v.campo)!.add(v.valor);
    }
  return [...porCampo].map(([campo, vals]) => filtroDe(campo, [...vals]));
}

const igual = (a: Valor[], b: Valor[]) => a.length === b.length && a.every((x, i) => x.campo === b[i].campo && x.valor === b[i].valor);

/**
 * Pulsar un punto: lo selecciona; pulsarlo otra vez lo quita. Con Ctrl se suman puntos, pero solo si son del mismo
 * (y único) campo y ninguno es vacío: así el filtro «uno de» es exacto y no selecciona de más.
 */
export function alternar(actual: Seleccion, visualId: string, punto: Valor[], sumar: boolean): Seleccion {
  const mismos = actual?.visualId === visualId ? actual.puntos : [];
  if (mismos.some(p => igual(p, punto))) {
    const resto = mismos.filter(p => !igual(p, punto));
    return resto.length ? { visualId, puntos: resto } : null;
  }
  const sumable = sumar && punto.length === 1 && punto[0].valor !== null &&
    mismos.every(p => p.length === 1 && p[0].campo === punto[0].campo && p[0].valor !== null);
  return { visualId, puntos: sumable ? [...mismos, punto] : [punto] };
}

/** ¿Cómo se pinta un punto del visual que tiene la selección? */
export function estadoPunto(s: Seleccion, visualId: string, punto: Valor[]): "" | "elegido" | "atenuado" {
  if (!s || s.visualId !== visualId) return "";
  const elegido = s.puntos.some(p => p.every(v => punto.some(x => x.campo === v.campo && x.valor === v.valor)));
  return elegido ? "elegido" : "atenuado";
}

export const nivelDe = (v: Visual, ruta: PasoExploracion[]) => Math.min(ruta.length, Math.max(0, v.categorias.length - 1));
const unicos = (l: string[]) => [...new Set(l.filter(Boolean))];
const medidas = (nombres: string[]) => unicos(nombres).map(medida => ({ medida }));

function base(parcial: Partial<ConsultaModelo>): ConsultaModelo {
  return { dimensiones: [], medidas: [], filtros: [], orden: [], calculosRapidos: [], limite: 1000, totalGeneral: false, ...parcial };
}

/** Operadores que se pueden elegir en los filtros propios de un visual, con cuántos valores necesita cada uno. */
export const OPERADORES: [string, string, 0 | 1 | 2 | "varios"][] = [
  ["en", "es uno de", "varios"], ["=", "es igual a", 1], ["<>", "es distinto de", 1], [">", "es mayor que", 1], [">=", "es mayor o igual que", 1],
  ["<", "es menor que", 1], ["<=", "es menor o igual que", 1], ["entre", "está entre", 2], ["contiene", "contiene", 1], ["empiezaCon", "empieza por", 1],
  ["vacio", "está vacío", 0], ["noVacio", "no está vacío", 0],
];

/** Un filtro a medio escribir no se envía: el visual se sigue viendo mientras se rellena. */
export function filtroCompleto(f: FiltroVisual): boolean {
  const op = OPERADORES.find(o => o[0] === f.operador);
  if (!op || !f.campo) return false;
  const llenos = f.valores.filter(x => x !== "").length;
  return op[2] === 0 ? true : op[2] === "varios" ? llenos > 0 : llenos === op[2] && f.valores.length === op[2];
}

export const filtrosPropios = (v: Visual): FiltroConsulta[] => v.opciones.filtros.filter(filtroCompleto)
  .map(f => ({ campo: f.campo, operador: f.operador, valores: f.operador === "vacio" || f.operador === "noVacio" ? [] : f.valores.filter(x => x !== "") }));

/** Traduce la configuración de un visual en la consulta principal al motor. Devuelve null si le faltan campos. */
export function consultaDe(v: Visual, filtros: FiltroConsulta[], ruta: PasoExploracion[]): ConsultaModelo | null {
  const o = v.opciones;
  const todos = [...filtros, ...filtrosPropios(v), ...ruta.map(p => filtroDe(p.campo, [p.valor]))];
  const orden = o.orden === "valor" && v.valores[0] ? [{ campo: v.valores[0], descendente: true }] : [];
  switch (v.tipo) {
    case "texto": return null;
    case "segmentacion":
      // Un rango de fechas no necesita consultar nada: son dos fechas que se escriben.
      return v.categorias[0] && o.estiloSegmento !== "rango" ? base({ dimensiones: [v.categorias[0]], filtros: todos, limite: 1000 }) : null;
    case "tarjeta":
    case "medidor":
      return v.valores[0] ? base({
        medidas: [...medidas([v.valores[0], o.objetivo, o.maximo, o.medidaMuestra, v.tipo === "tarjeta" ? o.medidaParte : ""]),
          ...(o.campoPeriodo ? [{ expresion: `MIN(${citar(o.campoPeriodo)})`, alias: "__desde" }, { expresion: `MAX(${citar(o.campoPeriodo)})`, alias: "__hasta" }] : [])],
        filtros: todos,
      }) : null;
    case "anillos":
      return v.valores.some(Boolean) ? base({ medidas: medidas(v.valores), filtros: todos }) : null;
    case "tabla":
      return v.categorias.length || v.valores.length ? base({
        dimensiones: v.categorias, medidas: medidas([...v.valores, o.medidaMuestra]), filtros: todos, orden,
        limite: o.limite, totalGeneral: v.categorias.length > 0 && v.valores.length > 0,
      }) : null;
    case "matriz":
      return v.categorias.length && v.serie && v.valores.length ? base({
        dimensiones: unicos([...v.categorias, v.serie]), medidas: medidas(v.valores), filtros: todos, limite: 20000,
      }) : null;
    case "dispersion":
      return v.categorias[0] && v.valores[0] && v.valores[1] ? base({
        dimensiones: unicos([v.categorias[0], v.serie]), medidas: medidas(v.valores.slice(0, 3)), filtros: todos,
        limite: 2000, totalGeneral: o.cuadrantes === "total",
      }) : null;
    default: {
      const categoria = v.categorias[nivelDe(v, ruta)];
      if (!categoria || !v.valores.length) return null;
      const conSerie = ["columnas", "barras", "lineas", "areas"].includes(v.tipo) && v.serie && v.serie !== categoria;
      return base({
        dimensiones: conSerie ? [categoria, v.serie] : [categoria],
        medidas: medidas(v.tipo === "combinado" ? [...v.valores, ...v.lineas] : conSerie ? [v.valores[0]] : v.valores),
        filtros: todos, orden: conSerie ? [] : orden, limite: conSerie ? 20000 : o.limite,
        // Estas gráficas necesitan el total del motor para saber si la medida se puede sumar.
        totalGeneral: ["circular", "treemap", "cascada"].includes(v.tipo),
      });
    }
  }
}

/** «Tabla[Columna]» escrito de forma válida en una expresión (con comillas si el nombre tiene espacios). */
export function citar(campo: string): string {
  const i = campo.indexOf("[");
  if (i < 0) return campo;
  const tabla = campo.slice(0, i);
  return /^[\p{L}_][\p{L}\p{N}_]*$/u.test(tabla) ? campo : `'${tabla.replace(/'/g, "''")}'${campo.slice(i)}`;
}

export const MAX_SERIES = 12;

export type Serie = { nombre: string; valores: (number | null)[]; medida: string; serieValor?: string | null };
export type Pivote = { categorias: (string | null)[]; series: Serie[]; seriesOmitidas: number };

const num = (v: unknown) => (typeof v === "number" ? v : null);

/** Convierte el resultado en categorías y series, tanto si las series son medidas como valores de un campo. */
export function pivotar(r: ResultadoConsulta, medidasPedidas: string[]): Pivote {
  const dims = r.columnas.filter(c => c.rol === "dimension").length;
  const categorias: (string | null)[] = [];
  const indice = new Map<string | null, number>();
  for (const f of r.filas) {
    const k = claveValor(f[0]);
    if (!indice.has(k)) { indice.set(k, categorias.length); categorias.push(k); }
  }
  if (dims < 2) {
    const series = medidasPedidas.map(m => {
      const col = r.columnas.findIndex(c => c.nombre === m);
      const valores: (number | null)[] = categorias.map(() => null);
      for (const f of r.filas) valores[indice.get(claveValor(f[0]))!] = num(f[col]);
      return { nombre: m, medida: m, valores };
    });
    return { categorias, series, seriesOmitidas: 0 };
  }
  const mapa = new Map<string | null, Serie>();
  for (const f of r.filas) {
    const s = claveValor(f[1]);
    if (!mapa.has(s)) mapa.set(s, { nombre: s ?? "(vacío)", medida: medidasPedidas[0], serieValor: s, valores: categorias.map(() => null) });
    mapa.get(s)!.valores[indice.get(claveValor(f[0]))!] = num(f[dims]);
  }
  // La serie vacía va al final: así los colores de las demás no cambian porque falte un dato.
  const todas = [...mapa.values()].sort((a, b) =>
    Number(a.serieValor === null) - Number(b.serieValor === null) || a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  return { categorias, series: todas.slice(0, MAX_SERIES), seriesOmitidas: Math.max(0, todas.length - MAX_SERIES) };
}
