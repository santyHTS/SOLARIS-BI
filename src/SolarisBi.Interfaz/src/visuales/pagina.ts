// Una página mientras se mira: lo filtrado, lo pulsado y el campo elegido en cada selector. Nada de esto se guarda.
import type { FiltroConsulta, Relacion } from "../api";
import { filtroDe, filtrosDeSeleccion } from "./consulta";
import type { PasoExploracion, Seleccion, Visual } from "./tipos";

export type Vista = {
  seleccion: Seleccion;
  /** Por segmentación: los valores marcados; en un rango de fechas, [desde, hasta]. */
  segmentos: Record<string, (string | null)[]>;
  rutas: Record<string, PasoExploracion[]>;
  /** Por visual con selector de campo: la posición del campo elegido. */
  elecciones: Record<string, number>;
  /** Visuales ocultados con «Qué se ve». */
  ocultos: string[];
  /** Valor elegido para cada parámetro del modelo con su deslizador; si no está, vale el inicial. */
  parametros: Record<string, number>;
};
export type EstadoLienzo = Vista & { visuales: Visual[] };

export const vistaVacia = (): Vista => ({ seleccion: null, segmentos: {}, rutas: {}, elecciones: {}, ocultos: [], parametros: {} });
export const lienzoVacio = (): EstadoLienzo => ({ visuales: [], ...vistaVacia() });

/** Las segmentaciones van en el panel de filtros; todo lo demás, en el lienzo, donde cada uno tiene su caja. */
export const zonaDe = (v: Visual) => (v.tipo === "segmentacion" ? "filtros" : "lienzo");

export const esRango = (v: Visual) => v.tipo === "segmentacion" && v.opciones.estiloSegmento === "rango";

/** El día siguiente de «aaaa-mm-dd». */
export function diaSiguiente(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const esDia = (x: string | null | undefined): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));

/** Lo que filtra una segmentación con lo que tiene marcado. */
export function filtrosDeSegmento(s: Visual, elegidos: (string | null)[]): FiltroConsulta[] {
  const campo = s.categorias[0];
  if (!campo || !elegidos.length) return [];
  if (!esRango(s)) return [filtroDe(campo, elegidos)];
  const [desde, hasta] = elegidos;
  const filtros: FiltroConsulta[] = [];
  if (esDia(desde)) filtros.push({ campo, operador: ">=", valores: [desde] });
  // «Hasta» incluye el día entero aunque el campo lleve hora: se filtra por «antes del día siguiente».
  if (esDia(hasta)) filtros.push({ campo, operador: "<", valores: [diaSiguiente(hasta)] });
  return filtros;
}

export const tablaDe = (campo: string) => campo.slice(0, campo.indexOf("[")).replace(/^'(.*)'$/, "$1").trim().toLowerCase();

/**
 * ¿Llega un filtro de la tabla `filtro` a un cálculo sobre la tabla `destino`? Se siguen las relaciones activas igual que el
 * motor: desde el lado «muchos» hacia el «uno»; en los dos sentidos si la relación es doble o uno a uno.
 */
export function alcanza(relaciones: Relacion[], destino: string, filtro: string): boolean {
  const vistas = new Set([destino.toLowerCase()]);
  const cola = [destino.toLowerCase()];
  while (cola.length) {
    const t = cola.shift()!;
    if (t === filtro.toLowerCase()) return true;
    for (const r of relaciones.filter(x => x.activa)) {
      const desde = r.desdeTabla.toLowerCase(), hacia = r.haciaTabla.toLowerCase();
      const siguiente = desde === t ? hacia : hacia === t && (r.direccion === "doble" || r.cardinalidad === "uno-uno") ? desde : null;
      if (siguiente !== null && !vistas.has(siguiente)) { vistas.add(siguiente); cola.push(siguiente); }
    }
  }
  return false;
}

/**
 * Los filtros que puede recibir la lista de valores de un campo. Una tabla del lado «uno» (por ejemplo, Agentes) no se
 * filtra desde la de hechos: su lista enseña todos sus valores en vez de dar un error.
 */
export const filtrosQueAlcanzan = (filtros: FiltroConsulta[], campo: string, relaciones: Relacion[]) =>
  filtros.filter(f => alcanza(relaciones, tablaDe(campo), tablaDe(f.campo)));

/** Filtros que recibe un visual: las segmentaciones de los demás y la selección cruzada si la hizo otro. */
export function filtrosPara(id: string, e: EstadoLienzo): FiltroConsulta[] {
  const deSegmentos = e.visuales
    .filter(s => s.tipo === "segmentacion" && s.id !== id)
    .flatMap(s => filtrosDeSegmento(s, e.segmentos[s.id] ?? []));
  return [...deSegmentos, ...(e.seleccion && e.seleccion.visualId !== id ? filtrosDeSeleccion(e.seleccion) : [])];
}

export const hayFiltros = (v: Vista) => !!v.seleccion || Object.values(v.segmentos).some(s => s.some(x => x !== ""));

/** Quita lo que había pulsado, marcado y explorado en un visual: se usa cuando cambian sus campos o se elimina. */
export function olvidar(v: Vista, id: string): Vista {
  const sin = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));
  return {
    seleccion: v.seleccion?.visualId === id ? null : v.seleccion,
    segmentos: sin(v.segmentos), rutas: sin(v.rutas), elecciones: sin(v.elecciones), ocultos: v.ocultos.filter(x => x !== id),
    parametros: v.parametros,
  };
}

/** ¿El cambio deja sin sentido la selección, la segmentación o el nivel que tenía el visual? */
export const cambianCampos = (antes: Visual, v: Visual) =>
  antes.tipo !== v.tipo || antes.serie !== v.serie || antes.categorias.join("|") !== v.categorias.join("|") ||
  antes.opciones.selectorCampos.join("|") !== v.opciones.selectorCampos.join("|") || antes.opciones.estiloSegmento !== v.opciones.estiloSegmento;

/** Intercambia un visual con el vecino de su misma zona. Se usa para ordenar los filtros. */
export function moverEnZona(visuales: Visual[], id: string, d: number): Visual[] {
  const l = [...visuales], i = l.findIndex(x => x.id === id);
  if (i < 0) return visuales;
  let j = i + d;
  while (j >= 0 && j < l.length && zonaDe(l[j]) !== zonaDe(l[i])) j += d;
  if (j < 0 || j >= l.length) return visuales;
  [l[i], l[j]] = [l[j], l[i]];
  return l;
}
