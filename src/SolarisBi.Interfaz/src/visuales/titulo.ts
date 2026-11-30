import { campoCorto, rotulo } from "../editor/informe";
import { alternativasDe } from "../editor/pozos";
import { NOMBRES, type Visual } from "./tipos";

/** «Motivo 2» → «motivo 2», para meterlo en una frase. Las siglas se dejan como están. */
const enFrase = (campo: string) => {
  const t = rotulo(campoCorto(campo));
  return /^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLocaleLowerCase("es") + t.slice(1) : t;
};

/**
 * Título de un visual ya «efectivo» (con el campo del selector puesto en las filas o el eje).
 * En un título propio, «{campo}» se sustituye por el campo que se está viendo.
 */
export function tituloDe(v: Visual): string {
  const c = v.categorias[0] ?? "";
  if (v.titulo.trim()) return v.titulo.replaceAll("{campo}", c ? enFrase(c) : "…");
  if (v.tipo === "segmentacion") return c ? rotulo(c) : NOMBRES.segmentacion;
  if (v.tipo === "tarjeta") return v.valores[0] || NOMBRES.tarjeta;
  if (alternativasDe(v).length && c) return `Por ${enFrase(c)}`;
  const m = v.valores.filter(Boolean).slice(0, 2).join(" y ");
  return m ? (c ? `${m} por ${enFrase(c)}` : m) : NOMBRES[v.tipo];
}
