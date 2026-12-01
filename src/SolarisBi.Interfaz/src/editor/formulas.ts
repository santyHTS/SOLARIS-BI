// Crear medidas sin escribir la fórmula a mano, y saber quién usa cada una. Sin interfaz.
import type { Medida } from "../api";
import type { Visual } from "../visuales/tipos";
import type { Informe } from "./informe";
import { campoCorto } from "./informe";
import { esNumero, pozosDe, type Elemento, type Pozo } from "./pozos";

export type Operacion = "suma" | "promedio" | "minimo" | "maximo" | "filas" | "distintos" | "division" | "porcentaje" | "libre";

export const OPERACIONES: [Operacion, string][] = [
  ["suma", "Suma"], ["promedio", "Promedio"], ["minimo", "Mínimo"], ["maximo", "Máximo"], ["filas", "Recuento de filas"],
  ["distintos", "Recuento de distintos"], ["division", "División"], ["porcentaje", "Porcentaje"], ["libre", "Fórmula escrita a mano"],
];

export type Asistente = { operacion: Operacion; columna: string; tabla: string; numerador: string; denominador: string };
export const asistenteVacio = (): Asistente => ({ operacion: "suma", columna: "", tabla: "", numerador: "", denominador: "" });

export const citarTabla = (t: string) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(t) ? t : `'${t.replace(/'/g, "''")}'`);

/** «Tabla[Columna]» tal y como se escribe en una fórmula: comillas si hacen falta y «]» doblado. */
export function referenciaCampo(campo: string): string {
  const i = campo.indexOf("[");
  return `${citarTabla(campo.slice(0, i))}[${campo.slice(i + 1, -1).replace(/\]/g, "]]")}]`;
}

/** Lo que puede ser numerador o denominador: una medida o la suma de una columna numérica. */
export type Operando = { valor: string; texto: string; formula: string };
export function operandos(medidas: Medida[], elementos: Elemento[]): Operando[] {
  return [
    ...medidas.map(m => ({ valor: `m:${m.nombre}`, texto: m.nombre, formula: `[${m.nombre}]` })),
    ...elementos.filter(e => e.clase === "campo" && esNumero(e.tipo))
      .map(e => ({ valor: `c:${e.nombre}`, texto: `Suma de ${e.nombre}`, formula: `suma(${referenciaCampo(e.nombre)})` })),
  ];
}

const FUNCION: Partial<Record<Operacion, string>> = { suma: "suma", promedio: "promedio", minimo: "minimo", maximo: "maximo", distintos: "distintos" };

/** La fórmula (en español) que sale de lo elegido en el asistente, o null si todavía falta algo. Dividir entre 0 no da error. */
export function construirFormula(a: Asistente, lista: Operando[]): string | null {
  if (a.operacion === "libre") return null;
  if (a.operacion === "filas") return a.tabla ? `filas(${citarTabla(a.tabla)})` : null;
  if (a.operacion === "division" || a.operacion === "porcentaje") {
    const n = lista.find(x => x.valor === a.numerador), d = lista.find(x => x.valor === a.denominador);
    return n && d ? `${n.formula} / ${d.formula}` : null;
  }
  return a.columna ? `${FUNCION[a.operacion]}(${referenciaCampo(a.columna)})` : null;
}

export const formatoSugerido = (o: Operacion) => (o === "porcentaje" ? "porcentaje" : o === "filas" || o === "distintos" ? "entero" : "numero");

export function nombreSugerido(a: Asistente, lista: Operando[]): string {
  const corto = (v: string) => { const x = lista.find(o => o.valor === v); return x ? (v.startsWith("c:") ? campoCorto(v.slice(2)) : x.texto) : ""; };
  if (a.operacion === "libre") return "";
  if (a.operacion === "filas") return a.tabla ? `Filas de ${a.tabla}` : "";
  if (a.operacion === "division") return a.numerador && a.denominador ? `${corto(a.numerador)} entre ${corto(a.denominador)}` : "";
  if (a.operacion === "porcentaje") return a.numerador && a.denominador ? `% ${corto(a.numerador)} sobre ${corto(a.denominador)}` : "";
  const rotulo = OPERACIONES.find(o => o[0] === a.operacion)![1].replace("Recuento de distintos", "Distintos");
  return a.columna ? `${rotulo} de ${campoCorto(a.columna)}` : "";
}

/** Por qué no vale un nombre de medida, o null si vale. */
export function problemaNombre(nombre: string, medidas: Medida[], tablas: string[]): string | null {
  const n = nombre.trim();
  if (!n) return "Ponle un nombre a la medida.";
  if (n.length > 80) return "El nombre admite hasta 80 caracteres.";
  if (/[[\]]/.test(n)) return "El nombre no puede llevar corchetes.";
  if (medidas.some(m => m.nombre.toLowerCase() === n.toLowerCase())) return "Ya hay una medida con ese nombre.";
  if (tablas.some(t => t.toLowerCase() === n.toLowerCase())) return "Una tabla ya se llama así.";
  return null;
}

/** Las medidas que usa un visual y en qué pozo está cada una. */
export function medidasDe(v: Visual): { pozo: Pozo; nombre: string }[] {
  return pozosDe(v.tipo).filter(p => p.acepta === "medida").flatMap(pozo => pozo.leer(v).map(nombre => ({ pozo, nombre })));
}

/** Quién usa una medida: cuántos gráficos del informe y qué otras medidas la citan. */
export function usosDeMedida(informe: Informe, medidas: Medida[], nombre: string): { graficos: number; medidas: string[] } {
  const graficos = informe.paginas.flatMap(p => p.visuales).filter(v => medidasDe(v).some(m => m.nombre === nombre)).length;
  const cita = `[${nombre.toLowerCase()}]`;
  return { graficos, medidas: medidas.filter(m => m.nombre !== nombre && m.expresion.toLowerCase().includes(cita)).map(m => m.nombre) };
}
