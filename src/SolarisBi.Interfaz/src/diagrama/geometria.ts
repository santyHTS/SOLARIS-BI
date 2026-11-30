// Geometría del diagrama de relaciones, sin interfaz: tamaños, colocación automática y trazado de las líneas.
import type { Relacion } from "../api";

export const ANCHO_TABLA = 220;
export const ALTO_CABECERA = 34;
export const ALTO_FILA = 22;
export const RELLENO = 6;
const FILAS_PLEGADA = 10;
/** Separación mínima para que la línea salga por lados enfrentados. */
const HOLGURA = 28;

export type Posicion = { x: number; y: number };

/** Las columnas que se enseñan: si hay muchas, las primeras más las que usan las relaciones. */
export function columnasVisibles(todas: string[], usadas: Set<string>, abierta: boolean): { visibles: string[]; ocultas: number } {
  if (abierta || todas.length <= FILAS_PLEGADA + 1) return { visibles: todas, ocultas: 0 };
  const visibles = todas.filter((c, i) => i < FILAS_PLEGADA || usadas.has(c));
  return { visibles, ocultas: todas.length - visibles.length };
}

export const altoDe = (filas: number, conBoton: boolean) => ALTO_CABECERA + (filas + (conBoton ? 1 : 0)) * ALTO_FILA + RELLENO * 2;

/** La altura del centro de una fila, contada desde el borde superior del diagrama. */
export const centroDeFila = (p: Posicion, fila: number) => p.y + ALTO_CABECERA + RELLENO + Math.max(0, fila) * ALTO_FILA + ALTO_FILA / 2;

export type Trazo = {
  d: string;
  medio: Posicion;
  /** Extremos con el sentido en que sale la línea (1 hacia la derecha, -1 hacia la izquierda). */
  desde: Posicion & { sentido: 1 | -1 };
  hasta: Posicion & { sentido: 1 | -1 };
};

/**
 * Una línea quebrada (horizontal, vertical, horizontal) entre dos filas de dos tablas. `desvio` separa el tramo vertical
 * cuando hay varias relaciones entre las mismas tablas, para que no queden una encima de otra.
 */
export function trazar(a: Posicion, filaA: number, b: Posicion, filaB: number, desvio = 0): Trazo {
  const ya = centroDeFila(a, filaA), yb = centroDeFila(b, filaB);
  let xa: number, xb: number, codo: number, sa: 1 | -1, sb: 1 | -1;
  if (b.x >= a.x + ANCHO_TABLA + HOLGURA) {
    xa = a.x + ANCHO_TABLA; xb = b.x; codo = (xa + xb) / 2; sa = 1; sb = -1;
  } else if (a.x >= b.x + ANCHO_TABLA + HOLGURA) {
    xa = a.x; xb = b.x + ANCHO_TABLA; codo = (xa + xb) / 2; sa = -1; sb = 1;
  } else {
    // Una encima de otra: se rodea por la derecha.
    xa = a.x + ANCHO_TABLA; xb = b.x + ANCHO_TABLA; codo = Math.max(xa, xb) + HOLGURA; sa = 1; sb = 1;
  }
  codo += desvio;
  return {
    d: `M ${xa} ${ya} H ${codo} V ${yb} H ${xb}`,
    medio: { x: codo, y: (ya + yb) / 2 },
    desde: { x: xa, y: ya, sentido: sa }, hasta: { x: xb, y: yb, sentido: sb },
  };
}

const COLUMNA_X = [380, 60, 700];
const SEPARACION = 48;

/**
 * Colocación automática: la tabla con más relaciones en el centro, las que se relacionan con ella a los lados
 * (y las suyas debajo de ellas) y las sueltas al final.
 */
export function disponer(tablas: { nombre: string; alto: number }[], relaciones: Relacion[]): Record<string, Posicion> {
  const vecinas = new Map(tablas.map(t => [t.nombre, new Set<string>()]));
  for (const r of relaciones) {
    vecinas.get(r.desdeTabla)?.add(r.haciaTabla);
    vecinas.get(r.haciaTabla)?.add(r.desdeTabla);
  }
  const columnaDe = new Map<string, number>();
  const porGrado = [...tablas].sort((a, b) => vecinas.get(b.nombre)!.size - vecinas.get(a.nombre)!.size);
  let turno = 0;
  for (const raiz of porGrado) {
    if (columnaDe.has(raiz.nombre) || !vecinas.get(raiz.nombre)!.size) continue;
    columnaDe.set(raiz.nombre, 0);
    const cola = [raiz.nombre];
    while (cola.length) {
      const actual = cola.shift()!;
      for (const v of vecinas.get(actual)!) {
        if (columnaDe.has(v) || !vecinas.has(v)) continue;
        // Las vecinas del centro se reparten a derecha e izquierda; las siguientes se quedan en su lado.
        columnaDe.set(v, columnaDe.get(actual) === 0 ? (turno++ % 2 === 0 ? 2 : 1) : columnaDe.get(actual)!);
        cola.push(v);
      }
    }
  }
  const alturas = [40, 40, 40];
  const salida: Record<string, Posicion> = {};
  const poner = (t: { nombre: string; alto: number }, col: number) => {
    salida[t.nombre] = { x: COLUMNA_X[col], y: alturas[col] };
    alturas[col] += t.alto + SEPARACION;
  };
  for (const t of porGrado.filter(x => columnaDe.has(x.nombre))) poner(t, columnaDe.get(t.nombre)!);
  const base = Math.max(...alturas);
  alturas.fill(base);
  porGrado.filter(x => !columnaDe.has(x.nombre)).forEach(t => poner(t, alturas.indexOf(Math.min(...alturas))));
  return salida;
}
