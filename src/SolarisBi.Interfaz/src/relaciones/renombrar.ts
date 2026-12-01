// Cambios de nombre de tablas y columnas, sin interfaz. El nombre original (el del origen) no se toca:
// una tabla guarda su origen aparte y una columna se renombra con un paso «renombrar» al final de sus pasos.
import type { Catalogo, DefinicionModelo, EstadoActualizacion, Paso, RenombreModelo, TablaModelo } from "../api";

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const ident = /^[\p{L}_][\p{L}\p{N}_.]*$/u;

/** Cómo se escribe una tabla en una expresión: entre comillas simples si no es un nombre simple. */
export const tablaEnExpresion = (t: string) => (ident.test(t) ? t : `'${t.replace(/'/g, "''")}'`);

type Cambio = { tabla?: [string, string]; columna?: { tabla: string; de: string; a: string } };

/**
 * Cambia las referencias de una expresión (medida o regla) sin tocar los textos entre comillas dobles:
 * Tabla[Columna], 'Tabla con espacios'[Columna] y la tabla suelta de COUNTROWS(Tabla) o ALL(Tabla).
 */
export function cambiarEnExpresion(expr: string, cambio: Cambio): string {
  let i = 0, out = "";
  const n = expr.length;
  const leerHasta = (cierre: string, desde: number) => {
    let j = desde, txt = "";
    while (j < n) {
      if (expr[j] === cierre) { if (expr[j + 1] === cierre) { txt += cierre; j += 2; continue; } j++; break; }
      txt += expr[j++];
    }
    return { txt, fin: j };
  };
  const tabla = (t: string, citada: boolean) => {
    if (cambio.tabla && igual(t, cambio.tabla[0])) return tablaEnExpresion(cambio.tabla[1]);
    return citada ? `'${t.replace(/'/g, "''")}'` : t;
  };
  while (i < n) {
    const c = expr[i];
    if (c === '"') { const { fin } = leerHasta('"', i + 1); out += expr.slice(i, fin); i = fin; continue; }
    let nombre: string | null = null, citada = false, fin = i;
    if (c === "'") { const r = leerHasta("'", i + 1); nombre = r.txt; fin = r.fin; citada = true; }
    else if (/[\p{L}_]/u.test(c)) { let j = i + 1; while (j < n && /[\p{L}\p{N}_.]/u.test(expr[j])) j++; nombre = expr.slice(i, j); fin = j; }
    if (nombre === null) {
      if (c === "[") { const { fin: f } = leerHasta("]", i + 1); out += expr.slice(i, f); i = f; continue; }
      out += c; i++; continue;
    }
    let k = fin;
    while (k < n && /\s/.test(expr[k])) k++;
    if (expr[k] === "[") {
      const { txt: col, fin: f } = leerHasta("]", k + 1);
      const cc = cambio.columna;
      const nuevaCol = cc && igual(nombre, cc.tabla) && igual(col, cc.de) ? cc.a : col;
      out += `${tabla(nombre, citada)}${expr.slice(fin, k)}[${nuevaCol.replace(/]/g, "]]")}]`;
      i = f; continue;
    }
    // Un nombre seguido de «(» es una función; si no, es una tabla suelta (o una palabra clave, que no coincidirá).
    out += !citada && expr[k] === "(" ? nombre : tabla(nombre, citada);
    i = fin;
  }
  return out;
}

/** «Tabla[Columna]» de los campos del informe y de las jerarquías. */
function cambiarCampo(campo: string, cambio: Cambio): string {
  const m = /^\s*(?:'((?:[^']|'')+)'|([^[\]']+?))\s*\[(.+)\]\s*$/.exec(campo);
  if (!m) return campo;
  const t = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2];
  const c = m[3].replace(/]]/g, "]");
  const nt = cambio.tabla && igual(t, cambio.tabla[0]) ? cambio.tabla[1] : t;
  const nc = cambio.columna && igual(t, cambio.columna.tabla) && igual(c, cambio.columna.de) ? cambio.columna.a : c;
  return nt === t && nc === c ? campo : `${nt}[${nc}]`;
}

/** Cambia todos los textos «Tabla[Columna]» de algo guardado como JSON (el informe), sin tocar las claves. */
export function cambiarCampos<T>(valor: T, cambio: Cambio): T {
  const recorrer = (x: unknown): unknown => {
    if (typeof x === "string") return cambiarCampo(x, cambio);
    if (Array.isArray(x)) return x.map(recorrer);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, recorrer(v)]));
    return x;
  };
  return recorrer(valor) as T;
}

export type ResultadoRenombre = { def: DefinicionModelo; avisos: string[] };

export function renombrarTabla(def: DefinicionModelo, de: string, a: string): ResultadoRenombre {
  const t = (x: string) => (igual(x, de) ? a : x);
  const cambio: Cambio = { tabla: [de, a] };
  return {
    def: {
      ...def,
      tablas: def.tablas.map(x => ({
        ...x, nombre: t(x.nombre),
        calendario: x.calendario ? { ...x.calendario, tabla: t(x.calendario.tabla) } : x.calendario,
        unificacion: x.unificacion ? { ...x.unificacion, principal: t(x.unificacion.principal), secundaria: t(x.unificacion.secundaria) } : x.unificacion,
        pasos: x.pasos.map(p => (typeof p.tabla === "string" ? { ...p, tabla: t(p.tabla) } : p)),
      })),
      relaciones: def.relaciones.map(r => ({ ...r, desdeTabla: t(r.desdeTabla), haciaTabla: t(r.haciaTabla) })),
      medidas: def.medidas.map(m => ({ ...m, expresion: cambiarEnExpresion(m.expresion, cambio) })),
      jerarquias: def.jerarquias.map(j => ({ ...j, niveles: j.niveles.map(n => cambiarCampo(n, cambio)) })),
    },
    avisos: [],
  };
}

export function renombrarColumna(def: DefinicionModelo, tabla: string, de: string, a: string): ResultadoRenombre {
  const avisos: string[] = [];
  const cambio: Cambio = { columna: { tabla, de, a } };
  const c = (t: string, col: string) => (igual(t, tabla) && igual(col, de) ? a : col);
  const tablas = def.tablas.map(x => {
    let y: TablaModelo = { ...x };
    if (igual(x.nombre, tabla)) {
      // Si la última transformación ya era este cambio de nombre, se ajusta en vez de añadir otra.
      const ultimo = x.pasos[x.pasos.length - 1];
      let pasos: Paso[];
      if (ultimo?.tipo === "renombrar" && typeof ultimo.nombre === "string" && igual(ultimo.nombre, de))
        pasos = igual(String(ultimo.columna ?? ""), a) ? x.pasos.slice(0, -1) : [...x.pasos.slice(0, -1), { ...ultimo, nombre: a }];
      else pasos = [...x.pasos, { tipo: "renombrar", columna: de, nombre: a }];
      const descripciones = { ...(x.descripcionColumnas ?? {}) };
      const clave = Object.keys(descripciones).find(k => igual(k, de));
      if (clave) { descripciones[a] = descripciones[clave]; delete descripciones[clave]; }
      y = { ...y, pasos, descripcionColumnas: x.descripcionColumnas ? descripciones : x.descripcionColumnas };
    }
    if (x.calendario && igual(x.calendario.tabla, tabla)) y.calendario = { ...x.calendario, columna: c(tabla, x.calendario.columna) };
    if (x.unificacion) {
      const u = x.unificacion;
      const p = igual(u.principal, tabla), s = igual(u.secundaria, tabla);
      if (p || s)
        y.unificacion = {
          ...u,
          claves: u.claves.map(k => ({ izquierda: p && igual(k.izquierda, de) ? a : k.izquierda, derecha: s && igual(k.derecha, de) ? a : k.derecha })),
          columnas: u.columnas?.map(n => (igual(n, de) ? a : s && igual(n, `${de}_${tabla}`) ? `${a}_${tabla}` : n)) ?? u.columnas,
        };
    }
    if (!igual(x.nombre, tabla) && x.pasos.some(p => typeof p.tabla === "string" && igual(p.tabla, tabla))) {
      y.pasos = x.pasos.map(p => (p.tipo === "combinar" && typeof p.tabla === "string" && igual(p.tabla, tabla) && Array.isArray(p.claves)
        ? { ...p, claves: (p.claves as { izquierda: string; derecha: string }[]).map(k => ({ ...k, derecha: igual(k.derecha, de) ? a : k.derecha })) } : p));
      avisos.push(`La tabla «${x.nombre}» combina o anexa «${tabla}»: si alguno de sus pasos usa la columna «${de}», revísalo.`);
    }
    return y;
  });
  return {
    def: {
      ...def, tablas,
      relaciones: def.relaciones.map(r => ({ ...r, desdeColumna: c(r.desdeTabla, r.desdeColumna), haciaColumna: c(r.haciaTabla, r.haciaColumna) })),
      medidas: def.medidas.map(m => ({ ...m, expresion: cambiarEnExpresion(m.expresion, cambio) })),
      jerarquias: def.jerarquias.map(j => ({ ...j, niveles: j.niveles.map(n => cambiarCampo(n, cambio)) })),
    },
    avisos,
  };
}

/** Por qué no vale un nombre de tabla (o null si vale). */
export function errorNombreTabla(def: DefinicionModelo, nuevo: string, actual?: string): string | null {
  const n = nuevo.trim();
  if (!n) return "El nombre no puede estar vacío.";
  if (n.length > 64) return "El nombre de una tabla admite como mucho 64 caracteres.";
  // eslint-disable-next-line no-control-regex
  if (/[[\]'"\\\u0000-\u001f]/.test(n)) return "El nombre no puede contener [ ] ' \" \\.";
  if (def.tablas.some(t => igual(t.nombre, n) && !(actual && igual(t.nombre, actual)))) return `Ya existe una tabla «${n}» en el modelo.`;
  if (def.medidas.some(m => igual(m.nombre, n))) return `Ya hay una medida llamada «${n}».`;
  return null;
}

/** Por qué no vale un nombre de columna dentro de su tabla (o null si vale). */
export function errorNombreColumna(columnas: string[], nuevo: string, actual?: string): string | null {
  const n = nuevo.trim();
  if (!n) return "El nombre no puede estar vacío.";
  if (n.length > 128) return "El nombre de una columna admite como mucho 128 caracteres.";
  if (/[[\]]/.test(n)) return "El nombre no puede contener corchetes.";
  if (columnas.some(c => igual(c, n) && !(actual && igual(c, actual)))) return `Ya existe una columna «${n}» en esta tabla.`;
  return null;
}

/** El nombre de la columna en el origen: deshace los pasos «renombrar» de la tabla, del último al primero. */
export function nombreOriginal(t: TablaModelo, columna: string): string {
  let n = columna;
  for (let i = t.pasos.length - 1; i >= 0; i--) {
    const p = t.pasos[i];
    if (p.tipo === "renombrar" && typeof p.nombre === "string" && typeof p.columna === "string" && igual(p.nombre, n)) n = p.columna;
  }
  return n;
}

// ---------- cambios de nombre todavía sin guardar ----------
// Los datos en memoria siguen con los nombres de antes hasta que se guarda: para enseñar y para preguntar se traducen.

/** El catálogo con los nombres nuevos aplicados. */
export function catalogoConNombres(c: Catalogo | null, rs: RenombreModelo[]): Catalogo | null {
  if (!c || rs.length === 0) return c;
  let tablas = c.tablas;
  for (const r of rs)
    tablas = tablas.map(t => r.tipo === "tabla"
      ? (igual(t.nombre, r.de) ? { ...t, nombre: r.a } : t)
      : (igual(t.nombre, r.tabla) ? { ...t, columnas: t.columnas.map(x => (igual(x.nombre, r.de) ? { ...x, nombre: r.a } : x)) } : t));
  return { ...c, tablas };
}

/** El estado de la última carga con los nombres nuevos aplicados. */
export function estadoConNombres(e: EstadoActualizacion | null, rs: RenombreModelo[]): EstadoActualizacion | null {
  if (!e || rs.length === 0) return e;
  let tablas = e.tablas, relaciones = e.relaciones;
  for (const r of rs) {
    if (r.tipo === "tabla") {
      const t = (x: string) => (igual(x, r.de) ? r.a : x);
      tablas = tablas?.map(x => ({ ...x, nombre: t(x.nombre) }));
      relaciones = relaciones?.map(x => ({ ...x, desdeTabla: t(x.desdeTabla), haciaTabla: t(x.haciaTabla) }));
    } else {
      const c = (tb: string, col: string) => (igual(tb, r.tabla) && igual(col, r.de) ? r.a : col);
      relaciones = relaciones?.map(x => ({ ...x, desdeColumna: c(x.desdeTabla, x.desdeColumna), haciaColumna: c(x.haciaTabla, x.haciaColumna) }));
    }
  }
  return { ...e, tablas, relaciones };
}

/** Nombre de una tabla en los datos cargados (deshace los cambios sin guardar). */
export function tablaEnDatos(rs: RenombreModelo[], tabla: string): string {
  let t = tabla;
  for (let i = rs.length - 1; i >= 0; i--) if (rs[i].tipo === "tabla" && igual(rs[i].a, t)) t = rs[i].de;
  return t;
}

/** Nombre de una columna en los datos cargados. */
export function columnaEnDatos(rs: RenombreModelo[], tabla: string, columna: string): string {
  let t = tabla, c = columna;
  for (let i = rs.length - 1; i >= 0; i--) {
    const r = rs[i];
    if (r.tipo === "tabla" && igual(r.a, t)) t = r.de;
    else if (r.tipo === "columna" && igual(r.tabla, t) && igual(r.a, c)) c = r.de;
  }
  return c;
}

/** Nombre que se enseña para una columna leída de los datos cargados. */
export function columnaVista(rs: RenombreModelo[], tablaDatos: string, columna: string): string {
  let t = tablaDatos, c = columna;
  for (const r of rs) {
    if (r.tipo === "tabla" && igual(r.de, t)) t = r.a;
    else if (r.tipo === "columna" && igual(r.tabla, t) && igual(r.de, c)) c = r.a;
  }
  return c;
}
