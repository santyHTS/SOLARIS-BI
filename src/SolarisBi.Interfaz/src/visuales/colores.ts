// Colores de series y categorías: siempre de la paleta (clases s0 a s11), nunca colores escritos a mano.
import type { ResultadoConsulta } from "../api";
import { claveValor, pivotar } from "./consulta";
import { etiqueta } from "./formato";
import type { TipoVisual, Visual } from "./tipos";

export const NUMERO_COLORES = 12;

/** La clase de color de una serie: la elegida por la persona o, si no, la que le toca por su posición. */
export const claseDe = (colores: Record<string, number>, nombre: string, i: number) => `s${colores[nombre] ?? i % NUMERO_COLORES}`;

export const CON_COLORES: TipoVisual[] = ["columnas", "barras", "lineas", "areas", "combinado", "circular", "treemap", "dispersion"];

/** Los nombres a los que se les puede elegir color, en el mismo orden en que se dibujan. */
export function nombresDeColor(v: Visual, res: ResultadoConsulta | null): string[] {
  if (!res || !CON_COLORES.includes(v.tipo)) return [];
  const dims = res.columnas.filter(c => c.rol === "dimension").length;
  if (v.tipo === "circular" || v.tipo === "treemap") {
    // Se dibujan de mayor a menor y solo los positivos.
    return res.filas.filter(f => typeof f[1] === "number" && (f[1] as number) > 0).sort((a, b) => (b[1] as number) - (a[1] as number))
      .map(f => etiqueta(claveValor(f[0]))).slice(0, 12);
  }
  if (v.tipo === "dispersion") return dims > 1 ? [...new Set(res.filas.map(f => etiqueta(claveValor(f[1]))))].slice(0, 12) : [];
  const pedidas = v.tipo === "combinado" ? [...v.valores, ...v.lineas] : dims > 1 ? [v.valores[0]] : v.valores;
  return pivotar(res, [...new Set(pedidas.filter(Boolean))]).series.map(s => s.nombre);
}
