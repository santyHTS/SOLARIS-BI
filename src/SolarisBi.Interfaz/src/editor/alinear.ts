// Colocación libre (como Looker Studio): varias cajas a la vez, alinear, repartir, igualar, agrupar y ordenar delante/detrás.
// Sin interfaz. Las cajas van en la rejilla de editor/rejilla.ts (60 columnas de ancho, filas de 8 px).
import { COLUMNAS, type Caja, type Cajas } from "./rejilla";

export type Alineacion = "izquierda" | "centro" | "derecha" | "arriba" | "medio" | "abajo";
export type Eje = "horizontal" | "vertical";

const FILA_MAXIMA = 100_000;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** El rectángulo que envuelve a las cajas indicadas. */
export function envolvente(cajas: Cajas, ids: string[]): Caja | null {
  const l = ids.map(id => cajas[id]).filter(Boolean);
  if (!l.length) return null;
  const x = Math.min(...l.map(c => c.x)), y = Math.min(...l.map(c => c.y));
  return { x, y, w: Math.max(...l.map(c => c.x + c.w)) - x, h: Math.max(...l.map(c => c.y + c.h)) - y };
}

/** Mueve varias cajas a la vez, como un bloque que no se sale de la rejilla. */
export function moverJuntas(cajas: Cajas, ids: string[], dx: number, dy: number): Cajas {
  const e = envolvente(cajas, ids);
  if (!e) return cajas;
  const mx = limitar(dx, -e.x, COLUMNAS - (e.x + e.w));
  const my = limitar(dy, -e.y, FILA_MAXIMA - e.y);
  const salida = { ...cajas };
  for (const id of ids) if (cajas[id]) salida[id] = { ...cajas[id], x: cajas[id].x + mx, y: cajas[id].y + my };
  return salida;
}

/** Alinea las cajas al borde o al centro del rectángulo que las envuelve. Los tamaños no cambian. */
export function alinear(cajas: Cajas, ids: string[], modo: Alineacion): Cajas {
  const e = envolvente(cajas, ids);
  if (!e || ids.length < 2) return cajas;
  const salida = { ...cajas };
  for (const id of ids) {
    const c = cajas[id];
    if (!c) continue;
    const x = modo === "izquierda" ? e.x : modo === "derecha" ? e.x + e.w - c.w : modo === "centro" ? Math.round(e.x + (e.w - c.w) / 2) : c.x;
    const y = modo === "arriba" ? e.y : modo === "abajo" ? e.y + e.h - c.h : modo === "medio" ? Math.round(e.y + (e.h - c.h) / 2) : c.y;
    salida[id] = { ...c, x: limitar(x, 0, COLUMNAS - c.w), y: Math.max(0, y) };
  }
  return salida;
}

/** Reparte las cajas con el mismo hueco entre ellas, entre la primera y la última del eje (hacen falta tres o más). */
export function distribuir(cajas: Cajas, ids: string[], eje: Eje): Cajas {
  const l = ids.filter(id => cajas[id]);
  if (l.length < 3) return cajas;
  const pos = (c: Caja) => (eje === "horizontal" ? c.x : c.y);
  const tam = (c: Caja) => (eje === "horizontal" ? c.w : c.h);
  const orden = [...l].sort((a, b) => pos(cajas[a]) - pos(cajas[b]));
  const primera = cajas[orden[0]], ultima = cajas[orden[orden.length - 1]];
  const ocupado = orden.reduce((s, id) => s + tam(cajas[id]), 0);
  const hueco = (pos(ultima) + tam(ultima) - pos(primera) - ocupado) / (orden.length - 1);
  const salida = { ...cajas };
  let cursor = pos(primera);
  for (const id of orden) {
    const c = cajas[id];
    const p = Math.round(cursor);
    salida[id] = eje === "horizontal" ? { ...c, x: limitar(p, 0, COLUMNAS - c.w) } : { ...c, y: Math.max(0, p) };
    cursor += tam(c) + hueco;
  }
  return salida;
}

/** Iguala el ancho o el alto de todas al de la caja de referencia (la primera seleccionada). */
export function igualar(cajas: Cajas, ids: string[], que: "ancho" | "alto", referencia: string): Cajas {
  const r = cajas[referencia];
  if (!r) return cajas;
  const salida = { ...cajas };
  for (const id of ids) {
    const c = cajas[id];
    if (!c || id === referencia) continue;
    salida[id] = que === "ancho" ? { ...c, w: r.w, x: limitar(c.x, 0, COLUMNAS - r.w) } : { ...c, h: r.h };
  }
  return salida;
}

/** Las cajas que toca un rectángulo de selección (arrastrar sobre el lienzo vacío). */
export function enMarco(cajas: Cajas, marco: Caja): string[] {
  return Object.entries(cajas)
    .filter(([, c]) => c.x < marco.x + marco.w && marco.x < c.x + c.w && c.y < marco.y + marco.h && marco.y < c.y + c.h)
    .map(([id]) => id);
}

/** Lo que queda seleccionado al pulsar `id`: solo él (y su grupo) o, con Ctrl/Mayús, se suma o se quita de lo que había. */
export function alternarSeleccion(actual: string[], id: string, sumar: boolean, grupoDe: (id: string) => string[]): string[] {
  const suyos = grupoDe(id);
  if (!sumar) return suyos;
  const yaEsta = suyos.every(x => actual.includes(x));
  return yaEsta ? actual.filter(x => !suyos.includes(x)) : [...actual, ...suyos.filter(x => !actual.includes(x))];
}

/** Delante o detrás: en el lienzo libre se pinta en el orden de la lista (el último, encima). */
export function alFrente<T extends { id: string }>(lista: T[], ids: string[]): T[] {
  return [...lista.filter(x => !ids.includes(x.id)), ...lista.filter(x => ids.includes(x.id))];
}
export function alFondo<T extends { id: string }>(lista: T[], ids: string[]): T[] {
  return [...lista.filter(x => ids.includes(x.id)), ...lista.filter(x => !ids.includes(x.id))];
}
