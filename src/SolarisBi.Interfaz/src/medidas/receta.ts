// Construir una medida eligiendo, sin escribir: lo que se elige («Suma de» + un campo, condiciones, operaciones, «Si…»)
// y la fórmula que sale, en español («suma(Ventas[Importe]) / suma(Metas[Meta])»), que el motor entiende tal cual.
// También lee de vuelta las fórmulas que crea (y las mismas escritas en DAX). Sin interfaz.
import { citarTabla, referenciaCampo } from "../editor/formulas";
import { aEspanol } from "./espanol";
import { analizar, type Nodo } from "./explicacion";

export type Agregacion = "suma" | "promedio" | "minimo" | "maximo" | "recuento" | "distintos" | "filas";
/** Clave, cómo se lee («Suma de») y la función interna (se escribe en español: «suma»). */
export const AGREGACIONES: [Agregacion, string, string][] = [
  ["suma", "Suma de", "SUM"], ["promedio", "Promedio de", "AVERAGE"], ["minimo", "Mínimo de", "MIN"], ["maximo", "Máximo de", "MAX"],
  ["recuento", "Cantidad de valores de", "COUNT"], ["distintos", "Valores distintos de", "DISTINCTCOUNT"], ["filas", "Número de filas de", "COUNTROWS"],
];
/** Suma y promedio solo tienen sentido con números. */
export const pideNumero = (a: Agregacion) => a === "suma" || a === "promedio";

export type Comparador = "=" | "<>" | ">" | ">=" | "<" | "<=" | "en";
export const COMPARADORES: [Comparador, string][] = [
  ["=", "es igual a"], ["<>", "es distinto de"], [">", "es mayor que"], [">=", "es mayor o igual que"],
  ["<", "es menor que"], ["<=", "es menor o igual que"], ["en", "es uno de"],
];

/** Un valor elegido: un dato del campo (o un número), un parámetro o una medida. */
export type Valor =
  | { tipo: "dato"; texto: string; numero: boolean }
  | { tipo: "parametro"; nombre: string }
  | { tipo: "medida"; nombre: string };
/** «Solo donde» el campo cumple la comparación. */
export type Condicion = { campo: string; op: Comparador; valores: Valor[] };

/**
 * Un cálculo: agregar un campo (o contar las filas de una tabla), una medida ya hecha o un valor suelto.
 * Los dos primeros admiten condiciones («solo donde») y campos o tablas cuyos filtros no cuentan («sin filtrar por»).
 */
export type Termino =
  | { tipo: "agregado"; agregacion: Agregacion; campo: string; condiciones: Condicion[]; ignorar: string[] }
  | { tipo: "medida"; nombre: string; condiciones: Condicion[]; ignorar: string[] }
  | { tipo: "valor"; valor: Valor };

export type Operador = "+" | "-" | "*" | "/";
export const OPERADORES: [Operador, string, string][] = [["/", "÷", "entre"], ["*", "×", "por"], ["+", "+", "más"], ["-", "−", "menos"]];

export type ComparadorSi = Exclude<Comparador, "en">;
/** O una cuenta (un término o varios unidos con ÷ × + −, de izquierda a derecha), o «Si A compara B, entonces X; si no, Y». */
export type Receta =
  | { forma: "calculo"; partes: Termino[]; operadores: Operador[] }
  | { forma: "si"; a: Termino; op: ComparadorSi; b: Termino; entonces: Termino; sino: Termino | null };

export const terminoVacio = (): Termino => ({ tipo: "agregado", agregacion: "suma", campo: "", condiciones: [], ignorar: [] });
export const valorVacio = (): Termino => ({ tipo: "valor", valor: { tipo: "dato", texto: "", numero: true } });
export const recetaVacia = (): Receta => ({ forma: "calculo", partes: [terminoVacio()], operadores: [] });

// ---------- de lo elegido a la fórmula ----------

const esNumeroEscrito = (t: string) => /^-?\d+(\.\d+)?$/.test(t.trim());

function valorFormula(v: Valor): string | null {
  if (v.tipo !== "dato") return v.nombre ? `[${v.nombre}]` : null;
  if (v.numero) return esNumeroEscrito(v.texto) ? v.texto.trim() : null;
  return `"${v.texto.replace(/"/g, '""')}"`;
}

function condicionFormula(c: Condicion): string | null {
  if (!c.campo || !c.valores.length) return null;
  const valores = c.valores.map(valorFormula);
  if (valores.some(v => v === null)) return null;
  return c.op === "en" ? `${referenciaCampo(c.campo)} en {${valores.join(", ")}}` : `${referenciaCampo(c.campo)} ${c.op} ${valores[0]}`;
}

const tablaOCampo = (x: string) => (x.includes("[") ? referenciaCampo(x) : citarTabla(x));

/** La fórmula de un término, o null si le falta algo por elegir. */
export function terminoFormula(t: Termino): string | null {
  if (t.tipo === "valor") return valorFormula(t.valor);
  let base: string;
  if (t.tipo === "medida") {
    if (!t.nombre) return null;
    base = `[${t.nombre}]`;
  } else {
    if (!t.campo) return null;
    const funcion = AGREGACIONES.find(a => a[0] === t.agregacion)![2];
    base = aEspanol(funcion);
  }
  const condiciones = t.condiciones.map(condicionFormula);
  if (condiciones.some(c => c === null)) return null;
  const filtros = [...condiciones, ...t.ignorar.map(x => `sin_filtrar(${tablaOCampo(x)})`)];
  // Una agregación lleva sus condiciones dentro: «suma(V[Importe], V[Zona] = "Norte")»; una medida, con calcular().
  if (t.tipo === "agregado") return `${base}(${[t.agregacion === "filas" ? citarTabla(t.campo) : referenciaCampo(t.campo), ...filtros].join(", ")})`;
  return filtros.length ? `calcular(${base}, ${filtros.join(", ")})` : base;
}

/** La fórmula de la receta, o null si todavía falta elegir algo. Dividir entre 0 no da error: el resultado queda vacío. */
export function formulaDe(r: Receta): string | null {
  if (r.forma === "si") {
    const [a, b, x] = [terminoFormula(r.a), terminoFormula(r.b), terminoFormula(r.entonces)];
    const y = r.sino ? terminoFormula(r.sino) : "";
    if (a === null || b === null || x === null || y === null) return null;
    return `si(${a} ${r.op} ${b}, ${x}${y ? `, ${y}` : ""})`;
  }
  let f = terminoFormula(r.partes[0]);
  if (f === null) return null;
  let sumaAbierta = false;
  for (let i = 0; i < r.operadores.length; i++) {
    const t = terminoFormula(r.partes[i + 1]);
    if (t === null) return null;
    const op = r.operadores[i];
    // Se calcula de izquierda a derecha, como se ha ido construyendo: «(A + B) × C».
    if (op === "/" || op === "*") { f = `${sumaAbierta ? `(${f})` : f} ${op} ${t}`; sumaAbierta = false; }
    else { f = `${f} ${op} ${t}`; sumaAbierta = true; }
  }
  return f;
}

/** Qué falta por elegir, para decirlo en una frase; null si está completa. */
export function queFalta(r: Receta): string | null {
  const terminos = r.forma === "si" ? [r.a, r.b, r.entonces, ...(r.sino ? [r.sino] : [])] : r.partes;
  for (const t of terminos) {
    if (t.tipo === "agregado" && !t.campo) return t.agregacion === "filas" ? "Elige la tabla." : "Elige el campo.";
    if (t.tipo === "medida" && !t.nombre) return "Elige la medida.";
    if (t.tipo === "valor" && terminoFormula(t) === null) return t.valor.tipo === "dato" ? "Escribe el número." : "Elige el parámetro.";
    if (t.tipo !== "valor" && t.condiciones.some(c => condicionFormula(c) === null)) return "Completa la condición: el campo y su valor.";
  }
  return null;
}

// ---------- de la fórmula a lo elegido (solo las que tienen esta forma) ----------

const COMPARACIONES = new Set(["=", "<>", ">", ">=", "<", "<="]);

/**
 * Lee una fórmula como receta para seguir construyéndola eligiendo. Devuelve null si no tiene una forma que el constructor
 * sepa mostrar (entonces se edita a mano). `parametros`: los nombres de los parámetros del modelo.
 */
export function recetaDe(expresion: string, parametros: string[] = []): Receta | null {
  if (!expresion.trim()) return recetaVacia();
  const esParametro = new Set(parametros.map(p => p.toLowerCase()));
  let n: Nodo;
  try { n = analizar(expresion); } catch { return null; }

  const valorDe = (x: Nodo): Valor | null => {
    if (x.k === "num") return { tipo: "dato", texto: x.v, numero: true };
    if (x.k === "un" && x.op === "-" && x.e.k === "num") return { tipo: "dato", texto: `-${x.e.v}`, numero: true };
    if (x.k === "txt") return { tipo: "dato", texto: x.v, numero: false };
    if (x.k === "ref") return esParametro.has(x.n.toLowerCase()) ? { tipo: "parametro", nombre: x.n } : { tipo: "medida", nombre: x.n };
    return null;
  };
  const terminoDe = (x: Nodo): Termino | null => {
    if (x.k === "fn" && x.f === "CALCULATE" && x.args.length >= 2) {
      const base = terminoDe(x.args[0]);
      if (!base || base.tipo === "valor" || base.condiciones.length || base.ignorar.length) return null;
      const condiciones: Condicion[] = [], ignorar: string[] = [];
      for (const m of x.args.slice(1)) {
        if (m.k === "fn" && m.f === "ALL" && m.args.length === 1) {
          const a = m.args[0];
          if (a.k === "nom") ignorar.push(a.t); else if (a.k === "col") ignorar.push(`${a.t}[${a.c}]`); else return null;
        } else if (m.k === "bin" && COMPARACIONES.has(m.op) && m.a.k === "col") {
          const v = valorDe(m.b);
          if (!v || v.tipo === "medida") return null;
          condiciones.push({ campo: `${m.a.t}[${m.a.c}]`, op: m.op as Comparador, valores: [v] });
        } else if (m.k === "en" && m.e.k === "col") {
          const vs = m.items.map(valorDe);
          if (vs.some(v => !v || v.tipo !== "dato")) return null;
          condiciones.push({ campo: `${m.e.t}[${m.e.c}]`, op: "en", valores: vs as Valor[] });
        } else return null;
      }
      return { ...base, condiciones, ignorar };
    }
    if (x.k === "fn" && x.args.length === 1) {
      const ag = AGREGACIONES.find(a => a[2] === x.f || (x.f === "AVG" && a[0] === "promedio"));
      const a = x.args[0];
      if (ag && ag[0] === "filas") return a.k === "nom" ? { tipo: "agregado", agregacion: "filas", campo: a.t, condiciones: [], ignorar: [] } : null;
      if (ag && a.k === "col") return { tipo: "agregado", agregacion: ag[0], campo: `${a.t}[${a.c}]`, condiciones: [], ignorar: [] };
      return null;
    }
    const v = valorDe(x);
    if (v?.tipo === "medida") return { tipo: "medida", nombre: v.nombre, condiciones: [], ignorar: [] };
    return v ? { tipo: "valor", valor: v } : null;
  };

  if (n.k === "fn" && n.f === "IF" && (n.args.length === 2 || n.args.length === 3)) {
    const prueba = n.args[0];
    if (prueba.k !== "bin" || !COMPARACIONES.has(prueba.op)) return null;
    const [a, b, entonces] = [terminoDe(prueba.a), terminoDe(prueba.b), terminoDe(n.args[1])];
    const sino = n.args[2] ? terminoDe(n.args[2]) : null;
    if (!a || !b || !entonces || (n.args[2] && !sino)) return null;
    return { forma: "si", a, op: prueba.op as ComparadorSi, b, entonces, sino };
  }

  const partes: Termino[] = [], operadores: Operador[] = [];
  const desplegar = (x: Nodo): boolean => {
    const unir = (izq: Nodo, der: Nodo, op: Operador) => {
      if (!desplegar(izq)) return false;
      const t = terminoDe(der);
      if (!t) return false;
      operadores.push(op); partes.push(t);
      return true;
    };
    if (x.k === "fn" && x.f === "DIVIDE" && x.args.length === 2) return unir(x.args[0], x.args[1], "/");
    if (x.k === "bin" && (x.op === "+" || x.op === "-" || x.op === "*" || x.op === "/")) return unir(x.a, x.b, x.op);
    const t = terminoDe(x);
    if (!t) return false;
    partes.push(t);
    return true;
  };
  return desplegar(n) ? { forma: "calculo", partes, operadores } : null;
}

// ---------- sugerencias para una medida nueva ----------

const corto = (campo: string) => /\[(.*)\]$/.exec(campo)?.[1] ?? campo;

/** Un nombre que describe lo elegido: «Suma de Importe», «Importe entre Meta»… (vacío si no hay uno claro). */
export function nombreDe(r: Receta): string {
  if (r.forma !== "calculo") return "";
  const nombre = (t: Termino) => (t.tipo === "agregado" ? (t.agregacion === "filas" ? `Filas de ${t.campo}` : corto(t.campo)) : t.tipo === "medida" ? t.nombre : "");
  const [a, b] = r.partes;
  if (r.partes.length === 1 && a.tipo === "agregado" && a.campo) {
    const rotulo = AGREGACIONES.find(x => x[0] === a.agregacion)![1];
    return a.agregacion === "filas" ? `Filas de ${a.campo}` : `${rotulo} ${corto(a.campo)}`;
  }
  if (r.partes.length === 2 && r.operadores[0] === "/" && nombre(a) && nombre(b)) return `${nombre(a)} entre ${nombre(b)}`;
  return "";
}

/** Contar da enteros; dividir, normalmente un porcentaje o un ratio (número). */
export function formatoDe(r: Receta): string {
  if (r.forma === "calculo" && r.partes.length === 1 && r.partes[0].tipo === "agregado" && ["recuento", "distintos", "filas"].includes(r.partes[0].agregacion)) return "entero";
  return "numero";
}
