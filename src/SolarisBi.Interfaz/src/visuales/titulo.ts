import { campoCorto, rotulo } from "../editor/informe";
import { selectorDe } from "../editor/pozos";
import { NOMBRES, type Visual } from "./tipos";

/** «Motivo 2» → «motivo 2», para meterlo en una frase. Las siglas se dejan como están. */
const enFrase = (campo: string) => {
  const t = rotulo(campoCorto(campo));
  return /^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLocaleLowerCase("es") + t.slice(1) : t;
};

/** La medida que se está viendo en un visual con selector de medida. */
const medidaElegida = (v: Visual) => (v.tipo === "combinado" && v.lineas.length ? v.lineas[0] : v.valores[0]) ?? "";

/**
 * Título de un visual ya «efectivo» (con lo elegido en su selector puesto en su sitio).
 * En un título propio, «{campo}» se sustituye por el campo que se está viendo y «{medida}» por la medida.
 * Con selector de medida y sin «{medida}», la medida va detrás: «Evolución semanal · % Adherencia».
 */
export function tituloDe(v: Visual): string {
  const c = v.categorias[0] ?? "";
  const selector = selectorDe(v);
  if (v.titulo.trim()) {
    const t = v.titulo.replaceAll("{campo}", c ? enFrase(c) : "…").replaceAll("{medida}", medidaElegida(v) || "…");
    return selector === "medida" && !v.titulo.includes("{medida}") && medidaElegida(v) ? `${t} · ${medidaElegida(v)}` : t;
  }
  if (v.tipo === "segmentacion") return c ? rotulo(c) : NOMBRES.segmentacion;
  if (v.tipo === "tarjeta") return v.valores[0] || NOMBRES.tarjeta;
  if (selector === "campo" && c) return `Por ${enFrase(c)}`;
  if (selector === "medida" && medidaElegida(v)) return c ? `${medidaElegida(v)} por ${enFrase(c)}` : medidaElegida(v);
  const m = v.valores.filter(Boolean).slice(0, 2).join(" y ");
  return m ? (c ? `${m} por ${enFrase(c)}` : m) : NOMBRES[v.tipo];
}
