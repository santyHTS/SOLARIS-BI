// La rejilla del lienzo, sin interfaz: tamaños iniciales, colocación y redimensionado.
// El ancho va en sesentavos de la página (así caben 5 tarjetas, 2 gráficas o 1 tabla por fila) y el alto en pasos de 8 px.
import type { TipoVisual } from "../visuales/tipos";

export const COLUMNAS = 60;
export const FILA = 8;
/** Separación entre visuales, en píxeles. */
export const HUECO = 10;
export const ALTO_MAXIMO = 400;
const FILA_MAXIMA = 100_000;

export type Caja = { x: number; y: number; w: number; h: number };
export type Cajas = Record<string, Caja>;
/** Los ocho tiradores: norte, sur, este, oeste y las cuatro esquinas. */
export type Asa = "n" | "s" | "e" | "o" | "ne" | "no" | "se" | "so";
export const ASAS: Asa[] = ["n", "s", "e", "o", "ne", "no", "se", "so"];

type Tamano = { w: number; h: number; minW: number; minH: number };
const GRAFICA: Tamano = { w: 30, h: 46, minW: 12, minH: 22 };
const TABLA: Tamano = { w: 60, h: 66, minW: 16, minH: 22 };

/** Tamaño con el que aparece cada tipo y el mínimo al que se puede reducir. */
export const TAMANOS: Record<TipoVisual, Tamano> = {
  tarjeta: { w: 12, h: 17, minW: 8, minH: 11 },
  medidor: { w: 20, h: 42, minW: 12, minH: 24 },
  anillos: { w: 40, h: 46, minW: 12, minH: 20 },
  columnas: GRAFICA, barras: GRAFICA, lineas: GRAFICA, areas: GRAFICA, combinado: GRAFICA, circular: GRAFICA,
  dispersion: GRAFICA, treemap: GRAFICA, embudo: GRAFICA, cascada: GRAFICA,
  tabla: TABLA, matriz: TABLA,
  texto: { w: 30, h: 16, minW: 8, minH: 7 },
  // Los filtros viven en su panel: su caja no se usa.
  segmentacion: { w: 12, h: 12, minW: 1, minH: 1 },
};

export const cajaInicial = (tipo: TipoVisual): Caja => ({ x: 0, y: 0, w: TAMANOS[tipo].w, h: TAMANOS[tipo].h });

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Mete una caja dentro de la rejilla y de los mínimos de su tipo. */
export function ajustar(c: Caja, tipo: TipoVisual): Caja {
  const t = TAMANOS[tipo];
  const w = limitar(Math.round(c.w), t.minW, COLUMNAS);
  const h = limitar(Math.round(c.h), t.minH, ALTO_MAXIMO);
  return { w, h, x: limitar(Math.round(c.x), 0, COLUMNAS - w), y: limitar(Math.round(c.y), 0, FILA_MAXIMA) };
}

/** Una caja leída de un informe guardado, o null si no es válida. */
export function leerCaja(x: unknown): Caja | null {
  if (!x || typeof x !== "object") return null;
  const { x: cx, y, w, h } = x as Record<string, unknown>;
  const enteros = [cx, y, w, h].every(n => typeof n === "number" && Number.isInteger(n));
  if (!enteros) return null;
  const c = { x: cx as number, y: y as number, w: w as number, h: h as number };
  return c.x >= 0 && c.y >= 0 && c.y <= FILA_MAXIMA && c.w >= 1 && c.h >= 1 && c.h <= ALTO_MAXIMO && c.x + c.w <= COLUMNAS ? c : null;
}

const cruzanColumnas = (a: Caja, b: Caja) => a.x < b.x + b.w && b.x < a.x + a.w;
export const chocan = (a: Caja, b: Caja) => cruzanColumnas(a, b) && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Deja la rejilla sin solapes y sin huecos por arriba. `prioridad` es la caja que se está moviendo o redimensionando:
 * la que comparte columnas con ella le cede el sitio si la movida queda por encima de su mitad.
 */
export function compactar(cajas: Cajas, prioridad?: string): Cajas {
  const movida = prioridad ? cajas[prioridad] : undefined;
  const clave = (id: string) => {
    const c = cajas[id];
    return !movida || id === prioridad || !cruzanColumnas(c, movida) ? c.y : c.y + Math.floor(c.h / 2);
  };
  const orden = Object.keys(cajas).sort((a, b) =>
    clave(a) - clave(b) || Number(b === prioridad) - Number(a === prioridad) || cajas[a].x - cajas[b].x);
  const puestas: Caja[] = [];
  const salida: Cajas = {};
  for (const id of orden) {
    const c = { ...cajas[id] };
    // Primero baja hasta no pisar a ninguna y después sube todo lo que pueda sin saltar por encima de nadie.
    for (let choque = puestas.find(p => chocan(p, c)); choque; choque = puestas.find(p => chocan(p, c))) c.y = choque.y + choque.h;
    while (c.y > 0 && !puestas.some(p => chocan(p, { ...c, y: c.y - 1 }))) c.y--;
    puestas.push(c);
    salida[id] = c;
  }
  return salida;
}

export const fondo = (cajas: Caja[]) => cajas.reduce((a, c) => Math.max(a, c.y + c.h), 0);

/** El primer sitio libre, de arriba abajo y de izquierda a derecha, donde cabe una caja de ese tamaño. */
export function primerHueco(ocupadas: Caja[], w: number, h: number): Caja {
  const ys = [...new Set([0, ...ocupadas.map(c => c.y + c.h)])].sort((a, b) => a - b);
  const xs = [...new Set([0, ...ocupadas.map(c => c.x + c.w)])].filter(x => x + w <= COLUMNAS).sort((a, b) => a - b);
  for (const y of ys)
    for (const x of xs) {
      const c = { x, y, w, h };
      if (!ocupadas.some(o => chocan(o, c))) return c;
    }
  return { x: 0, y: fondo(ocupadas), w, h };
}

/** Coloca en filas, de izquierda a derecha y en el orden recibido. Es lo que hace «Organizar». */
export function fluir(elementos: { id: string; w: number; h: number }[]): Cajas {
  const salida: Cajas = {};
  let x = 0, y = 0, altoFila = 0;
  for (const e of elementos) {
    if (x + e.w > COLUMNAS) { y += altoFila; x = 0; altoFila = 0; }
    salida[e.id] = { x, y, w: e.w, h: e.h };
    x += e.w;
    altoFila = Math.max(altoFila, e.h);
  }
  return compactar(salida);
}

/**
 * Estirar o encoger desde un tirador: el lado contrario no se mueve. Con `proporcion`, ancho y alto cambian a la vez
 * y manda el que más haya cambiado.
 */
export function redimensionar(origen: Caja, asa: Asa, dx: number, dy: number, tipo: TipoVisual, proporcion: boolean): Caja {
  const min = TAMANOS[tipo];
  const oeste = asa.includes("o"), este = asa.includes("e"), norte = asa.includes("n"), sur = asa.includes("s");
  const maxW = oeste ? origen.x + origen.w : COLUMNAS - origen.x;
  const maxH = norte ? Math.min(ALTO_MAXIMO, origen.y + origen.h) : ALTO_MAXIMO;
  const minW = Math.min(min.minW, maxW), minH = Math.min(min.minH, maxH);
  let w = limitar(origen.w + (este ? dx : oeste ? -dx : 0), minW, maxW);
  let h = limitar(origen.h + (sur ? dy : norte ? -dy : 0), minH, maxH);
  if (proporcion) {
    const porAncho = (este || oeste) && (!(norte || sur) || Math.abs(w - origen.w) / origen.w >= Math.abs(h - origen.h) / origen.h);
    const maximo = Math.min(maxW / origen.w, maxH / origen.h);
    const minimo = Math.min(maximo, Math.max(minW / origen.w, minH / origen.h));
    const escala = limitar(porAncho ? w / origen.w : h / origen.h, minimo, maximo);
    w = limitar(Math.round(origen.w * escala), minW, maxW);
    h = limitar(Math.round(origen.h * escala), minH, maxH);
  }
  return { w, h, x: oeste ? origen.x + origen.w - w : origen.x, y: norte ? origen.y + origen.h - h : origen.y };
}

export const desplazar = (origen: Caja, dx: number, dy: number): Caja =>
  ({ ...origen, x: limitar(origen.x + dx, 0, COLUMNAS - origen.w), y: limitar(origen.y + dy, 0, FILA_MAXIMA) });

/**
 * La rejilla al llevar `id` hasta `destino` (en `cajas` está todavía donde empezó). Si se suelta sobre otra del mismo
 * tamaño, intercambian sus sitios; si no, lo que estorbe baja.
 */
export function moverA(cajas: Cajas, id: string, destino: Caja): Cajas {
  const origen = cajas[id];
  const cx = destino.x + destino.w / 2, cy = destino.y + destino.h / 2;
  const gemela = Object.keys(cajas).find(k => {
    const c = cajas[k];
    return k !== id && c.w === origen.w && c.h === origen.h && cx >= c.x && cx < c.x + c.w && cy >= c.y && cy < c.y + c.h;
  });
  return compactar(gemela ? { ...cajas, [id]: cajas[gemela], [gemela]: origen } : { ...cajas, [id]: destino }, id);
}

export type Flecha = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Mover con el teclado: a los lados, una columna; arriba o abajo, cambia el sitio con el vecino. */
export function moverConTeclado(cajas: Cajas, id: string, flecha: Flecha): Cajas {
  const c = cajas[id];
  if (flecha === "ArrowLeft" || flecha === "ArrowRight")
    return compactar({ ...cajas, [id]: desplazar(c, flecha === "ArrowLeft" ? -1 : 1, 0) }, id);
  const vecinos = Object.entries(cajas).filter(([k, v]) => k !== id && cruzanColumnas(v, c) && (flecha === "ArrowUp" ? v.y < c.y : v.y > c.y))
    .map(([, v]) => v).sort((a, b) => (flecha === "ArrowUp" ? b.y - a.y : a.y - b.y));
  const vecino = vecinos[0];
  if (!vecino) return cajas;
  const y = flecha === "ArrowUp" ? vecino.y : vecino.y + Math.floor(vecino.h / 2) + 1;
  return compactar({ ...cajas, [id]: { ...c, y } }, id);
}

/** Dónde se pinta una caja, en píxeles. `fila` es el alto de una fila (8 px, o escalado en una hoja fija). */
export const enPixeles = (c: Caja, anchoColumna: number, fila = FILA) => ({
  left: c.x * anchoColumna + HUECO / 2, top: c.y * fila, width: c.w * anchoColumna - HUECO, height: c.h * fila - HUECO,
});
