// Ayudas para escribir una medida, sin interfaz: colores por tipo de pieza, autocompletado, ayuda de la función y revisión rápida.
import { comoTexto, explicarMedida } from "./explicacion";
import { FUNCIONES, firma, funcion } from "./funciones";

export type Clase = "funcion" | "desconocida" | "campo" | "tabla" | "medida" | "texto" | "numero" | "operador" | "parentesis" | "espacio" | "otro";
export type Segmento = { texto: string; clase: Clase };
export type Datos = { tablas: { nombre: string; columnas: { nombre: string; tipo: string }[] }[]; medidas: { nombre: string; expresion: string }[] };

const LETRA = /[\p{L}_]/u, PALABRA = /[\p{L}\p{N}_.]/u;
const CLAVES = new Set(["AND", "OR", "NOT", "IN", "TRUE", "FALSE", "Y", "O", "NO", "EN", "VERDADERO", "FALSO"]);
const LOGICOS = new Set(["TRUE", "FALSE", "VERDADERO", "FALSO"]);
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const citarTabla = (t: string) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(t) ? t : `'${t.replace(/'/g, "''")}'`);

/** Hasta dónde llega un texto delimitado (comillas o corchete) que empieza en «i»; si no se cierra, hasta el final. */
function cierre(s: string, i: number, c: string): number {
  let j = i + 1;
  while (j < s.length) {
    if (s[j] === c) { if (s[j + 1] === c) { j += 2; continue; } return j + 1; } // «""», «''» y «]]» son el carácter escrito, no el cierre
    j++;
  }
  return s.length;
}

/** La fórmula en trozos con su clase, sin perder ni un carácter (se pinta debajo del cuadro de texto). */
export function colorear(s: string): Segmento[] {
  const r: Segmento[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { let j = i; while (j < s.length && /\s/.test(s[j])) j++; r.push({ texto: s.slice(i, j), clase: "espacio" }); i = j; continue; }
    if (c === '"') { const j = cierre(s, i, '"'); r.push({ texto: s.slice(i, j), clase: "texto" }); i = j; continue; }
    if (c === "'") {
      const j = cierre(s, i, "'");
      if (s[j] === "[") { const k = cierre(s, j, "]"); r.push({ texto: s.slice(i, k), clase: "campo" }); i = k; }
      else { r.push({ texto: s.slice(i, j), clase: "tabla" }); i = j; }
      continue;
    }
    if (c === "[") { const j = cierre(s, i, "]"); r.push({ texto: s.slice(i, j), clase: "medida" }); i = j; continue; }
    if (/\d/.test(c)) { let j = i; while (j < s.length && /[\d.]/.test(s[j])) j++; r.push({ texto: s.slice(i, j), clase: "numero" }); i = j; continue; }
    if (LETRA.test(c)) {
      let j = i; while (j < s.length && PALABRA.test(s[j])) j++;
      const palabra = s.slice(i, j);
      let k = j; while (k < s.length && s[k] === " ") k++;
      if (s[j] === "[") { const f = cierre(s, j, "]"); r.push({ texto: s.slice(i, f), clase: "campo" }); i = f; continue; }
      const clase: Clase = s[k] === "(" ? (funcion(palabra) ? "funcion" : "desconocida")
        : CLAVES.has(palabra.toUpperCase()) ? (LOGICOS.has(palabra.toUpperCase()) ? "numero" : "operador") : "tabla";
      r.push({ texto: palabra, clase }); i = j; continue;
    }
    r.push({ texto: c, clase: "(),".includes(c) ? "parentesis" : "+-*/%&=<>{}!|".includes(c) ? "operador" : "otro" });
    i++;
  }
  return r;
}

/** Lo que se está escribiendo donde está el cursor y qué trozo se sustituye al elegir una sugerencia. */
export type Contexto =
  | { tipo: "columna"; tabla: string; prefijo: string; desde: number; hasta: number }
  | { tipo: "medida"; prefijo: string; desde: number; hasta: number }
  | { tipo: "tablaCitada"; prefijo: string; desde: number; hasta: number }
  | { tipo: "nombre"; prefijo: string; desde: number; hasta: number };

export function contextoEn(s: string, pos: number, forzado = false): Contexto | null {
  // ¿Dentro de un texto, un nombre entre comillas o un corchete sin cerrar?
  let i = 0, abierto: { c: string; desde: number } | null = null;
  while (i < pos) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "[") {
      const fin = cierre(s, i, c === "[" ? "]" : c);
      if (fin > pos || (fin === s.length && s[fin - 1] !== (c === "[" ? "]" : c))) { abierto = { c, desde: i }; break; }
      i = fin; continue;
    }
    i++;
  }
  const tragaCierre = (c: string) => (s[pos] === c ? 1 : 0);
  if (abierto?.c === '"') return null;
  if (abierto?.c === "'") return { tipo: "tablaCitada", prefijo: s.slice(abierto.desde + 1, pos), desde: abierto.desde, hasta: pos + tragaCierre("'") };
  if (abierto?.c === "[") {
    const b = abierto.desde;
    // ¿Hay una tabla justo delante del corchete?
    let j = b;
    if (s[b - 1] === "'") { const q = s.lastIndexOf("'", b - 2); if (q >= 0) return { tipo: "columna", tabla: s.slice(q + 1, b - 1).replace(/''/g, "'"), prefijo: s.slice(b + 1, pos), desde: q, hasta: pos + tragaCierre("]") }; }
    while (j > 0 && PALABRA.test(s[j - 1])) j--;
    if (j < b && LETRA.test(s[j])) return { tipo: "columna", tabla: s.slice(j, b), prefijo: s.slice(b + 1, pos), desde: j, hasta: pos + tragaCierre("]") };
    return { tipo: "medida", prefijo: s.slice(b + 1, pos), desde: b, hasta: pos + tragaCierre("]") };
  }
  let j = pos;
  while (j > 0 && PALABRA.test(s[j - 1])) j--;
  let k = pos;
  while (k < s.length && PALABRA.test(s[k])) k++;
  if (j < pos && LETRA.test(s[j])) return { tipo: "nombre", prefijo: s.slice(j, pos), desde: j, hasta: k };
  return forzado ? { tipo: "nombre", prefijo: "", desde: pos, hasta: pos } : null;
}

export type Sugerencia = {
  tipo: "funcion" | "campo" | "medida" | "tabla";
  etiqueta: string; insertar: string;
  /** Dónde queda el cursor dentro de lo insertado (por defecto, al final). */
  cursor?: number;
  detalle: string; descripcion?: string; ejemplo?: string;
};

const ORDEN = { funcion: 0, campo: 1, medida: 2, tabla: 3 };

/** Lo que encaja con lo escrito: primero lo que empieza igual y, dentro, funciones, campos, medidas y tablas. */
export function sugerencias(ctx: Contexto, datos: Datos, maximo = 12): Sugerencia[] {
  const p = sinTildes(ctx.prefijo);
  const nota = (n: string) => (sinTildes(n).startsWith(p) ? 0 : sinTildes(n).includes(p) ? 1 : 2);
  const campo = (t: string, c: { nombre: string; tipo: string }): Sugerencia =>
    ({ tipo: "campo", etiqueta: `${t}[${c.nombre}]`, insertar: `${citarTabla(t)}[${c.nombre.replace(/]/g, "]]")}]`, detalle: `columna · ${c.tipo.toLowerCase()}` });
  const medida = (m: Datos["medidas"][number]): Sugerencia => {
    const e = explicarMedida(m.expresion);
    return { tipo: "medida", etiqueta: m.nombre, insertar: `[${m.nombre.replace(/]/g, "]]")}]`, detalle: "medida", descripcion: e ? comoTexto(e.piezas) : m.expresion };
  };
  let lista: { s: Sugerencia; n: number }[] = [];
  const meter = (s: Sugerencia, nombre: string) => { const n = nota(nombre); if (n < 2) lista.push({ s, n }); };

  if (ctx.tipo === "columna") {
    const t = datos.tablas.find(x => sinTildes(x.nombre) === sinTildes(ctx.tabla));
    for (const c of t?.columnas ?? []) meter(campo(t!.nombre, c), c.nombre);
  } else if (ctx.tipo === "medida") {
    for (const m of datos.medidas) meter(medida(m), m.nombre);
  } else if (ctx.tipo === "tablaCitada") {
    for (const t of datos.tablas) meter({ tipo: "tabla", etiqueta: t.nombre, insertar: citarTabla(t.nombre), detalle: `tabla · ${t.columnas.length} columnas` }, t.nombre);
  } else {
    for (const f of FUNCIONES)
      meter({ tipo: "funcion", etiqueta: f.nombre, insertar: `${f.nombre}()`, cursor: f.nombre.length + 1, detalle: firma(f), descripcion: f.descripcion, ejemplo: f.ejemplo }, f.nombre);
    for (const t of datos.tablas) {
      for (const c of t.columnas) { const n = Math.min(nota(c.nombre), nota(t.nombre)); if (n < 2 && p) lista.push({ s: campo(t.nombre, c), n }); }
      meter({ tipo: "tabla", etiqueta: t.nombre, insertar: citarTabla(t.nombre), detalle: `tabla · ${t.columnas.length} columnas` }, t.nombre);
    }
    for (const m of datos.medidas) meter(medida(m), m.nombre);
  }
  lista = lista.sort((a, b) => a.n - b.n || ORDEN[a.s.tipo] - ORDEN[b.s.tipo] || a.s.etiqueta.localeCompare(b.s.etiqueta, "es"));
  return lista.slice(0, maximo).map(x => x.s);
}

/** El texto con la sugerencia puesta y dónde queda el cursor. */
export function aplicar(s: string, ctx: Contexto, sug: Sugerencia): { texto: string; cursor: number } {
  return { texto: s.slice(0, ctx.desde) + sug.insertar + s.slice(ctx.hasta), cursor: ctx.desde + (sug.cursor ?? sug.insertar.length) };
}

/** La función dentro de cuyos paréntesis está el cursor y en qué argumento (para enseñar su estructura). */
export function llamadaEn(s: string, pos: number): { funcion: string; argumento: number } | null {
  const pila: { nombre: string; arg: number }[] = [];
  let i = 0, palabra = "";
  while (i < pos) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "[") { i = cierre(s, i, c === "[" ? "]" : c); palabra = ""; continue; }
    if (LETRA.test(c) || (palabra && PALABRA.test(c))) { palabra = i > 0 && /\s/.test(s[i - 1]) ? c : palabra + c; i++; continue; }
    if (c === "(") pila.push({ nombre: palabra.toUpperCase(), arg: 0 });
    else if (c === "{") pila.push({ nombre: "{", arg: 0 });
    else if (c === "," && pila.length) pila[pila.length - 1].arg++;
    else if ((c === ")" || c === "}") && pila.length) pila.pop();
    if (!/\s/.test(c)) palabra = "";
    i++;
  }
  for (let k = pila.length - 1; k >= 0; k--) if (pila[k].nombre && pila[k].nombre !== "{" && funcion(pila[k].nombre)) return { funcion: pila[k].nombre, argumento: pila[k].arg };
  return null;
}

/** Revisión rápida mientras se escribe: lo que falta o sobra, sin preguntar al servidor. Null si no se ve nada raro. */
export function revisar(s: string): string | null {
  if (!s.trim()) return null;
  let parentesis = 0;
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "[") {
      const cierra = c === "[" ? "]" : c, fin = cierre(s, i, cierra);
      if (s[fin - 1] !== cierra || fin - 1 === i) return c === "[" ? "Falta cerrar el corchete «]»." : `Faltan las comillas de cierre «${c}».`;
      i = fin; continue;
    }
    if (c === "(") parentesis++;
    if (c === ")" && --parentesis < 0) return "Sobra un paréntesis «)».";
    i++;
  }
  if (parentesis > 0) return parentesis === 1 ? "Falta cerrar un paréntesis «)»." : `Faltan ${parentesis} paréntesis «)» por cerrar.`;
  if (/[,(+\-*/&=<>]\s*$/.test(s)) return "La fórmula está incompleta: falta lo que va después del último símbolo.";
  for (const seg of colorear(s))
    if (seg.clase === "desconocida") {
      const parecida = FUNCIONES.find(f => sinTildes(f.nombre).startsWith(sinTildes(seg.texto).slice(0, 3)));
      return `La función «${seg.texto}» no existe.${parecida ? ` ¿Querías decir ${parecida.nombre}?` : ""}`;
    }
  return null;
}
