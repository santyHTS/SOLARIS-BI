// La hoja de cada página: tamaño, orientación y dónde van los filtros. Sin interfaz.
// Los tamaños van en píxeles CSS a 96 ppp (A4 = 297 × 210 mm). El lienzo se dibuja dentro, con su rejilla de 60 columnas.

/** «ajustar»: ancho completo, como los informes de SOLARIS (sin hoja fija; el lienzo crece hacia abajo). */
export type TamanoHoja = "ajustar" | "16:9" | "4:3" | "a4" | "carta" | "personalizado";
export type Orientacion = "horizontal" | "vertical";
/** «izquierda»: tarjeta vertical a la izquierda del lienzo; «arriba»: franja horizontal encima. */
export type PosicionFiltros = "izquierda" | "arriba";

/**
 * «auto»: los visuales se acomodan solos (suben y se apartan al mover otro), como hasta ahora.
 * «libre»: cada uno se queda donde se suelta, pueden solaparse, y se alinean, agrupan y ordenan, como en Looker Studio.
 */
export type Colocacion = "auto" | "libre";

export type FormatoHoja = { tamano: TamanoHoja; orientacion: Orientacion; filtros: PosicionFiltros; colocacion: Colocacion; ancho: number; alto: number };

export const NOMBRE_AJUSTAR = "Ancho completo (como SOLARIS)";
export const TAMANOS_HOJA: Record<Exclude<TamanoHoja, "personalizado" | "ajustar">, { nombre: string; ancho: number; alto: number }> = {
  "16:9": { nombre: "Panorámica 16:9", ancho: 1280, alto: 720 },
  "4:3": { nombre: "Pantalla 4:3", ancho: 1024, alto: 768 },
  a4: { nombre: "A4", ancho: 1123, alto: 794 },
  carta: { nombre: "Carta", ancho: 1056, alto: 816 },
};
export const NOMBRE_PERSONALIZADO = "Personalizado";

/** Límites del tamaño personalizado (los mismos que comprueba el servidor). */
export const LADO_MINIMO = 320;
export const LADO_MAXIMO = 4000;

export const formatoPorDefecto = (): FormatoHoja => ({ tamano: "ajustar", orientacion: "horizontal", filtros: "izquierda", colocacion: "auto", ancho: 1280, alto: 720 });

const limitar = (v: number) => Math.min(LADO_MAXIMO, Math.max(LADO_MINIMO, Math.round(v)));

/** Ancho y alto finales de la hoja, ya con la orientación aplicada; null con «ancho completo» (no hay hoja fija). */
export function medidasHoja(f: FormatoHoja): { ancho: number; alto: number } | null {
  if (f.tamano === "ajustar") return null;
  const base = f.tamano === "personalizado" ? { ancho: limitar(f.ancho), alto: limitar(f.alto) } : TAMANOS_HOJA[f.tamano];
  const largo = Math.max(base.ancho, base.alto), corto = Math.min(base.ancho, base.alto);
  return f.orientacion === "vertical" ? { ancho: corto, alto: largo } : { ancho: largo, alto: corto };
}

const de = <T extends string>(x: unknown, validos: readonly T[], porDefecto: T): T => (validos.includes(x as T) ? x as T : porDefecto);

/** Lo guardado, comprobado. Un informe anterior (sin formato) toma el predeterminado. */
export function leerFormato(x: unknown): FormatoHoja {
  const base = formatoPorDefecto();
  if (!x || typeof x !== "object" || Array.isArray(x)) return base;
  const o = x as Record<string, unknown>;
  const numero = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? limitar(v) : d);
  return {
    tamano: de(o.tamano, ["ajustar", "16:9", "4:3", "a4", "carta", "personalizado"] as const, base.tamano),
    orientacion: de(o.orientacion, ["horizontal", "vertical"] as const, base.orientacion),
    filtros: de(o.filtros, ["izquierda", "arriba"] as const, base.filtros),
    colocacion: de(o.colocacion, ["auto", "libre"] as const, base.colocacion),
    ancho: numero(o.ancho, base.ancho),
    alto: numero(o.alto, base.alto),
  };
}

/**
 * Alto en píxeles de una fila de la rejilla. En una hoja fija, la hoja se estira o encoge al ancho disponible y las filas con
 * ella, para que se vea con su proporción real; con «ancho completo», las filas miden siempre lo mismo.
 */
export function altoFila(f: FormatoHoja, anchoLienzo: number, filaBase: number): number {
  const m = medidasHoja(f);
  if (!m || anchoLienzo <= 0) return filaBase;
  return Math.max(2, filaBase * anchoLienzo / m.ancho);
}
