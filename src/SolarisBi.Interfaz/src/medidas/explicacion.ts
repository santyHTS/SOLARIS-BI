// Una medida explicada en lenguaje sencillo: DIVIDE(SUM(Ventas[Importe]), SUM(Metas[Meta]), 0) → «Suma de Importe ÷ Suma de Meta».
// Lee la misma sintaxis que el motor (Tabla[Columna], 'Tabla con espacios'[Columna], [Medida], funciones y operadores),
// con las funciones en español (suma, dividir, si…) o con su nombre de DAX.
import { AGREGACIONES_MOTOR, aMotor, normalizar } from "./espanol";

export type Pieza =
  | { tipo: "texto"; texto: string }
  | { tipo: "op"; texto: string }
  | { tipo: "campo"; tabla: string; columna: string }
  | { tipo: "tabla"; tabla: string }
  | { tipo: "medida"; nombre: string }
  | { tipo: "parametro"; nombre: string }
  | { tipo: "valor"; texto: string };

/** El árbol de una fórmula (lo usa también el constructor de medidas para leer las que creó). */
export type Nodo =
  | { k: "num"; v: string } | { k: "txt"; v: string } | { k: "log"; v: boolean }
  | { k: "col"; t: string; c: string } | { k: "ref"; n: string } | { k: "nom"; t: string }
  | { k: "fn"; f: string; args: Nodo[] } | { k: "bin"; op: string; a: Nodo; b: Nodo } | { k: "un"; op: string; e: Nodo }
  | { k: "en"; e: Nodo; items: Nodo[] };

/** «p»: dónde empieza el trozo (para saber si una palabra va pegada a un corchete: entonces es una tabla). */
type Token = { t: "num" | "txt" | "id" | "q" | "br" | "op" | "fin"; v: string; p: number };

function tokenizar(s: string): Token[] {
  const r: Token[] = [];
  let i = 0;
  const hasta = (cierre: string) => {
    let txt = "";
    i++;
    while (i < s.length) {
      if (s[i] === cierre) { if (s[i + 1] === cierre) { txt += cierre; i += 2; continue; } i++; return txt; }
      txt += s[i++];
    }
    throw new Error("sin cerrar");
  };
  while (i < s.length) {
    const c = s[i], p = i;
    if (/\s/.test(c)) { i++; continue; }
    if (/\d/.test(c) || (c === "." && /\d/.test(s[i + 1] ?? ""))) { let j = i; while (j < s.length && /[\d.]/.test(s[j])) j++; r.push({ t: "num", v: s.slice(i, j), p }); i = j; continue; }
    if (c === '"') { r.push({ t: "txt", v: hasta('"'), p }); continue; }
    if (c === "'") { r.push({ t: "q", v: hasta("'"), p }); continue; }
    if (c === "[") { r.push({ t: "br", v: hasta("]"), p }); continue; }
    if (/[\p{L}_]/u.test(c)) { let j = i + 1; while (j < s.length && /[\p{L}\p{N}_.]/u.test(s[j])) j++; r.push({ t: "id", v: s.slice(i, j), p }); i = j; continue; }
    const dos = s.slice(i, i + 2);
    if (["<>", "<=", ">=", "!=", "&&", "||"].includes(dos)) { r.push({ t: "op", v: dos === "!=" ? "<>" : dos === "&&" ? "AND" : dos === "||" ? "OR" : dos, p }); i += 2; continue; }
    if ("+-*/%&=<>(),{}".includes(c)) { r.push({ t: "op", v: c, p }); i++; continue; }
    throw new Error(`carácter ${c}`);
  }
  r.push({ t: "fin", v: "", p: s.length });
  return r;
}

/**
 * El árbol de una fórmula, en español o en DAX: las funciones quedan con su nombre interno (SUM, DIVIDE…), las palabras
 * y, o, no, en, verdadero y falso valen igual que AND, OR, NOT, IN, TRUE y FALSE, y «suma(col, condición…)» se lee como
 * calcular(suma(col), condición…). Es lo mismo que hace el motor.
 */
export function analizar(texto: string): Nodo {
  const tk = tokenizar(texto);
  let p = 0;
  const actual = () => tk[p];
  const es = (v: string) => actual().t === "op" && actual().v === v;
  const palabra = (v: string) => actual().t === "id" && normalizar(actual().v) === v;
  // La palabra española no cuenta si va pegada a un corchete: entonces es una tabla que se llama así.
  const clave = (ingles: string, espanol: string) => palabra(ingles) ||
    (palabra(espanol) && !(tk[p + 1].t === "br" && tk[p + 1].p === actual().p + actual().v.length));
  const esperar = (v: string) => { if (!es(v)) throw new Error(`se esperaba ${v}`); p++; };

  const expr = (): Nodo => o();
  const o = (): Nodo => { let a = y(); while (clave("OR", "O") || es("OR")) { p++; a = { k: "bin", op: "OR", a, b: y() }; } return a; };
  const y = (): Nodo => { let a = comparar(); while (clave("AND", "Y") || es("AND")) { p++; a = { k: "bin", op: "AND", a, b: comparar() }; } return a; };
  const comparar = (): Nodo => {
    const a = sumar();
    for (const op of ["=", "<>", "<=", ">=", "<", ">"]) if (es(op)) { p++; return { k: "bin", op, a, b: sumar() }; }
    if (clave("IN", "EN")) {
      p++;
      const llave = es("{");
      if (!llave && !es("(")) throw new Error("se esperaba una lista");
      p++;
      const items: Nodo[] = [];
      if (!es(llave ? "}" : ")")) { items.push(expr()); while (es(",")) { p++; items.push(expr()); } }
      esperar(llave ? "}" : ")");
      return { k: "en", e: a, items };
    }
    return a;
  };
  const sumar = (): Nodo => { let a = multiplicar(); while (es("+") || es("-") || es("&")) { const op = tk[p++].v; a = { k: "bin", op, a, b: multiplicar() }; } return a; };
  const multiplicar = (): Nodo => { let a = unario(); while (es("*") || es("/") || es("%")) { const op = tk[p++].v; a = { k: "bin", op, a, b: unario() }; } return a; };
  const unario = (): Nodo => {
    if (es("-") || es("+")) { const op = tk[p++].v; return { k: "un", op, e: unario() }; }
    if (clave("NOT", "NO")) { p++; return { k: "un", op: "NOT", e: unario() }; }
    return primario();
  };
  const primario = (): Nodo => {
    const t = tk[p++];
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "txt") return { k: "txt", v: t.v };
    if (t.t === "br") return { k: "ref", n: t.v };
    if (t.t === "op" && t.v === "(") { const e = expr(); esperar(")"); return e; }
    if (t.t === "q" || t.t === "id") {
      if (actual().t === "br") return { k: "col", t: t.v, c: tk[p++].v };
      const n = normalizar(t.v);
      if (t.t === "id" && !es("(") && (n === "TRUE" || n === "VERDADERO" || n === "FALSE" || n === "FALSO")) return { k: "log", v: n === "TRUE" || n === "VERDADERO" };
      if (t.t === "id" && es("(")) {
        p++;
        const args: Nodo[] = [];
        if (!es(")")) { args.push(expr()); while (es(",")) { p++; args.push(expr()); } }
        esperar(")");
        const f = aMotor(t.v);
        if (AGREGACIONES_MOTOR.has(f) && args.length > 1) return { k: "fn", f: "CALCULATE", args: [{ k: "fn", f, args: [args[0]] }, ...args.slice(1)] };
        return { k: "fn", f, args };
      }
      return { k: "nom", t: t.v };
    }
    throw new Error("expresión no válida");
  };
  const n = expr();
  if (actual().t !== "fin") throw new Error("sobra texto");
  return n;
}

const AGREGACION: Record<string, string> = {
  SUM: "Suma de", AVERAGE: "Promedio de", AVG: "Promedio de", MIN: "Mínimo de", MAX: "Máximo de",
  COUNT: "Cantidad de valores de", DISTINCTCOUNT: "Cantidad de valores distintos de",
};
const FUNCION: Record<string, string> = {
  ROUND: "Redondeo de", ABS: "Valor absoluto de", YEAR: "Año de", MONTH: "Mes de", DAY: "Día de", UPPER: "Mayúsculas de",
  LOWER: "Minúsculas de", LEN: "Longitud de", TRIM: "Sin espacios:", INT: "Parte entera de", SQRT: "Raíz cuadrada de",
};
const OPERADOR: Record<string, string> = {
  "/": "÷", "*": "×", "-": "−", "+": "+", "%": "módulo", "&": "unido a", "=": "=", "<>": "≠", "<": "<", ">": ">", "<=": "≤", ">=": "≥", AND: "y", OR: "o",
};
const PRIORIDAD: Record<string, number> = { OR: 1, AND: 2, "=": 4, "<>": 4, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "&": 5, "*": 6, "/": 6, "%": 6 };

const tx = (texto: string): Pieza => ({ tipo: "texto", texto });

/** Los nombres de los parámetros del modelo: [Nombre] es un parámetro y no una medida. Se fija al explicar. */
let parametrosConocidos = new Set<string>();

/** Las piezas de la explicación; con prioridad para saber cuándo hacen falta paréntesis. */
function explicar(n: Nodo, exterior = 0): Pieza[] {
  switch (n.k) {
    case "num": return [{ tipo: "valor", texto: n.v.replace(".", ",") }];
    case "txt": return [{ tipo: "valor", texto: `«${n.v}»` }];
    case "log": return [{ tipo: "valor", texto: n.v ? "verdadero" : "falso" }];
    case "col": return [{ tipo: "campo", tabla: n.t, columna: n.c }];
    case "ref": return [parametrosConocidos.has(n.n.toLowerCase()) ? { tipo: "parametro", nombre: n.n } : { tipo: "medida", nombre: n.n }];
    case "nom": return [{ tipo: "tabla", tabla: n.t }];
    case "un": return n.op === "NOT" ? [tx("no"), ...explicar(n.e, 7)] : [{ tipo: "op", texto: n.op === "-" ? "−" : "+" }, ...explicar(n.e, 7)];
    case "en": return [...explicar(n.e, 5), tx("es uno de"), ...n.items.flatMap((x, i) => [...(i ? [tx(",")] : []), ...explicar(x)])];
    case "bin": {
      const p = PRIORIDAD[n.op] ?? 4;
      const cuerpo = [...explicar(n.a, p), { tipo: "op" as const, texto: OPERADOR[n.op] ?? n.op }, ...explicar(n.b, p + 1)];
      return p < exterior ? [tx("("), ...cuerpo, tx(")")] : cuerpo;
    }
    case "fn": {
      const a = n.args;
      if (AGREGACION[n.f] && a.length === 1) return [tx(AGREGACION[n.f]), ...explicar(a[0], 9)];
      if (n.f === "COUNTROWS" && a.length === 1) return [tx("Número de filas de"), ...explicar(a[0], 9)];
      if (n.f === "DIVIDE" && (a.length === 2 || a.length === 3)) {
        const cuerpo = [...explicar(a[0], 6), { tipo: "op" as const, texto: "÷" }, ...explicar(a[1], 7)];
        const resto = a.length === 3 ? [tx("(si el divisor es 0:"), ...explicar(a[2]), tx(")")] : [];
        return 6 < exterior ? [tx("("), ...cuerpo, tx(")"), ...resto] : [...cuerpo, ...resto];
      }
      if (n.f === "CALCULATE" && a.length >= 1) {
        const filtros = a.slice(1);
        if (!filtros.length) return explicar(a[0], exterior);
        const partes = filtros.map(f => f.k === "fn" && (f.f === "ALL" || f.f === "REMOVEFILTERS")
          ? [tx("sin filtrar por"), ...f.args.flatMap((x, i) => [...(i ? [tx(",")] : []), ...explicar(x)])]
          : [tx("solo donde"), ...explicar(f)]);
        return [...explicar(a[0], 9), tx("("), ...partes.flatMap((x, i) => [...(i ? [tx("y")] : []), ...x]), tx(")")];
      }
      if (n.f === "IF" && (a.length === 2 || a.length === 3))
        return [tx("Si"), ...explicar(a[0]), tx("→"), ...explicar(a[1]), ...(a.length === 3 ? [tx("; si no →"), ...explicar(a[2])] : [])];
      if (FUNCION[n.f] && a.length >= 1) return [tx(FUNCION[n.f]), ...explicar(a[0], 9), ...a.slice(1).flatMap(x => [tx(","), ...explicar(x)])];
      return [tx(`${n.f.toLowerCase()}(`), ...a.flatMap((x, i) => [...(i ? [tx(",")] : []), ...explicar(x)]), tx(")")];
    }
  }
}

/** Qué hace la medida, en una palabra (por la operación principal). */
function tipo(n: Nodo): string {
  if (n.k === "fn") {
    if (n.f === "DIVIDE") return "División";
    if (n.f === "CALCULATE") return "Cálculo con filtros";
    if (n.f === "IF") return "Condición";
    if (AGREGACION[n.f]) return AGREGACION[n.f].replace(/ de$/, "");
    if (n.f === "COUNTROWS") return "Recuento de filas";
  }
  if (n.k === "bin") return { "/": "División", "*": "Multiplicación", "+": "Suma de valores", "-": "Resta" }[n.op] ?? "Operación";
  if (n.k === "ref") return "Usa otra medida";
  return "Cálculo";
}

export type Explicacion = { tipo: string; piezas: Pieza[] };

/**
 * La explicación de una expresión, o null si no se puede leer (entonces se enseña la fórmula tal cual).
 * `parametros`: los nombres de los parámetros del modelo, para enseñarlos como parámetros y no como medidas.
 */
export function explicarMedida(expresion: string, parametros: string[] = []): Explicacion | null {
  parametrosConocidos = new Set(parametros.map(p => p.toLowerCase()));
  try {
    const n = analizar(expresion);
    return { tipo: tipo(n), piezas: explicar(n) };
  } catch {
    return null;
  } finally {
    parametrosConocidos = new Set();
  }
}

const VERBO: Record<string, string> = {
  SUM: "Suma todos los valores de", AVERAGE: "Calcula el promedio de", AVG: "Calcula el promedio de", MIN: "Devuelve el valor más pequeño de",
  MAX: "Devuelve el valor más grande de", COUNT: "Cuenta las filas que tienen valor en", DISTINCTCOUNT: "Cuenta cuántos valores distintos hay en",
};

/** Qué hace la medida, en una frase: «Divide la suma de Importe entre la suma de Meta». Null si no se puede leer. */
export function fraseMedida(expresion: string): string | null {
  let n: Nodo;
  try { n = analizar(expresion); } catch { return null; }
  const t = (x: Nodo) => comoTexto(explicar(x));
  // En mitad de la frase, «Suma de…» pasa a minúscula; los nombres de medidas y campos se dejan como están.
  const minuscula = (x: Nodo) => {
    const p = explicar(x);
    if (p[0]?.tipo === "texto") p[0] = { tipo: "texto", texto: p[0].texto[0].toLocaleLowerCase("es") + p[0].texto.slice(1) };
    return comoTexto(p);
  };
  const columna = (x: Nodo) => (x.k === "col" ? `${x.c} (tabla ${x.t})` : minuscula(x));
  if (n.k === "fn" && n.f === "DIVIDE" && n.args.length >= 2)
    return `Divide ${minuscula(n.args[0])} entre ${minuscula(n.args[1])}${n.args[2] ? `; si el divisor es 0, devuelve ${t(n.args[2])}` : ""}.`;
  if (n.k === "bin" && n.op === "/") return `Divide ${minuscula(n.a)} entre ${minuscula(n.b)}.`;
  if (n.k === "fn" && VERBO[n.f] && n.args.length === 1) return `${VERBO[n.f]} ${columna(n.args[0])}.`;
  if (n.k === "fn" && n.f === "COUNTROWS" && n.args.length === 1) return `Cuenta las filas de la tabla ${t(n.args[0])}.`;
  if (n.k === "fn" && n.f === "IF" && n.args.length >= 2)
    return `Si ${minuscula(n.args[0])}, devuelve ${minuscula(n.args[1])}${n.args[2] ? `; si no, ${minuscula(n.args[2])}` : ""}.`;
  return `Calcula ${minuscula(n)}.`;
}

/** La explicación como texto plano (para pruebas y lectores de pantalla). */
export function comoTexto(piezas: Pieza[]): string {
  return piezas.map(p => (p.tipo === "campo" ? p.columna : p.tipo === "tabla" ? p.tabla : p.tipo === "medida" || p.tipo === "parametro" ? p.nombre : p.texto))
    .join(" ").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/ ,/g, ",").replace(/ ;/g, ";");
}
