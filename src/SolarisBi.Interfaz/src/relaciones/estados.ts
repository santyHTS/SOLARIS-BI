// Estado de cada tabla y relación (con su color) a partir de la última carga, las comprobaciones de origen y la estructura.
import { api, ErrorApi, type Catalogo, type DefinicionModelo, type EstadoActualizacion, type EstadoRelacionCargada, type Relacion, type TablaModelo } from "../api";
import { claveRelacion, parColumnas, peor, problemasDe, referenciasEn, type Estado, type Nivel, type Problema } from "./modelo";

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Resultado de comprobar una conexión o el objeto que lee una tabla. Se guarda cuándo se hizo: no es el estado «en vivo». */
export type Comprobacion = { nivel: Nivel; mensaje: string; cuando: number; ms?: number };
export type Comprobaciones = { conexiones: Record<number, Comprobacion>; tablas: Record<string, Comprobacion>; enCurso: boolean };
export const sinComprobar = (): Comprobaciones => ({ conexiones: {}, tablas: {}, enCurso: false });

const motivo = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

/**
 * Comprueba cada conexión que usa el modelo (servidor, base de datos, credenciales) y que cada tabla de origen
 * existe y se puede leer (sus columnas). No lee datos, así que no gasta cuota en orígenes de pago.
 */
export async function comprobarOrigenes(def: DefinicionModelo, alAvanzar: (c: Comprobaciones) => void): Promise<Comprobaciones> {
  const res: Comprobaciones = { conexiones: {}, tablas: {}, enCurso: true };
  const ids = [...new Set(def.tablas.flatMap(t => (t.origen ? [t.origen.conexionId] : [])))];
  for (const id of ids) {
    const inicio = Date.now();
    try {
      const p = await api.probarConexion(id);
      res.conexiones[id] = { nivel: p.ok ? "ok" : "error", mensaje: p.ok ? `Conexión correcta${p.version ? ` (${p.version})` : ""}.` : p.mensaje, cuando: Date.now(), ms: p.milisegundos };
    } catch (x) {
      // Sin permiso para probarla no se sabe si funciona: queda sin verificar, no en rojo.
      const sinPermiso = x instanceof ErrorApi && (x.estado === 403 || x.estado === 401);
      res.conexiones[id] = { nivel: sinPermiso ? "neutro" : "error", mensaje: sinPermiso ? "No tienes permiso para comprobar esta conexión." : motivo(x), cuando: Date.now(), ms: Date.now() - inicio };
    }
    alAvanzar({ ...res });
  }
  for (const t of def.tablas.filter(t => t.origen)) {
    const c = res.conexiones[t.origen!.conexionId];
    if (c?.nivel === "error") { res.tablas[t.nombre] = { nivel: "error", mensaje: "No se pudo comprobar: su conexión falla.", cuando: Date.now() }; continue; }
    const inicio = Date.now();
    try {
      const cols = await api.columnas(t.origen!.conexionId, { esquema: t.origen!.esquema, nombre: t.origen!.nombre, tipo: "" });
      res.tablas[t.nombre] = cols.length === 0
        ? { nivel: "error", mensaje: `El objeto «${t.origen!.nombre}» no existe en el origen o no tiene columnas.`, cuando: Date.now() }
        : { nivel: "ok", mensaje: `El objeto de origen existe y se puede leer (${cols.length} columnas).`, cuando: Date.now(), ms: Date.now() - inicio };
    } catch (x) {
      const sinPermiso = x instanceof ErrorApi && (x.estado === 403 || x.estado === 401);
      res.tablas[t.nombre] = { nivel: sinPermiso ? "neutro" : "error", mensaje: sinPermiso ? "No tienes permiso para explorar este origen." : motivo(x), cuando: Date.now() };
    }
    alAvanzar({ ...res });
  }
  res.enCurso = false;
  return res;
}

/** Si la última actualización falló por esta tabla, su mensaje (el servidor nombra la tabla entre «»). */
export function errorDeCarga(estado: EstadoActualizacion | null, tabla: string): string | null {
  const act = estado?.actualizacion;
  if (act?.estado !== "error" || !act.mensaje) return null;
  return referenciasEn(act.mensaje).some(r => igual(r.tabla, tabla)) ? act.mensaje : null;
}

/** De qué otras tablas del modelo depende una tabla (calendario, unificación, combinar y anexar). */
export function dependencias(t: TablaModelo): string[] {
  return [
    ...(t.calendario ? [t.calendario.tabla] : []),
    ...(t.unificacion ? [t.unificacion.principal, t.unificacion.secundaria] : []),
    ...t.pasos.flatMap(p => ((p.tipo === "combinar" || p.tipo === "anexar") && typeof p.tabla === "string" ? [p.tabla] : [])),
  ];
}

type Contexto = { def: DefinicionModelo; catalogo: Catalogo | null; estado: EstadoActualizacion | null; comprobaciones: Comprobaciones };

/** Estado de una tabla: conexión, objeto de origen, última carga y tablas de las que depende (los errores se propagan). */
export function estadoTabla(t: TablaModelo, ctx: Contexto, pila: string[] = []): Estado {
  const detalles: string[] = [];
  const cat = ctx.catalogo?.tablas.find(x => igual(x.nombre, t.nombre));
  const conexion = t.origen ? ctx.comprobaciones.conexiones[t.origen.conexionId] : undefined;
  const objeto = ctx.comprobaciones.tablas[t.nombre];
  if (conexion?.nivel === "error") return { nivel: "error", texto: "Conexión fallida", detalles: [conexion.mensaje] };
  if (objeto?.nivel === "error") return { nivel: "error", texto: "Origen con error", detalles: [objeto.mensaje] };
  const carga = errorDeCarga(ctx.estado, t.nombre);
  if (carga) return { nivel: "error", texto: "Falló la última actualización", detalles: [carga] };
  for (const d of dependencias(t)) {
    const otra = ctx.def.tablas.find(x => igual(x.nombre, d));
    if (!otra) return { nivel: "error", texto: "Depende de una tabla que no existe", detalles: [`Usa «${d}», que no está en el modelo.`] };
    if (pila.some(p => igual(p, d))) return { nivel: "error", texto: "Dependencia circular", detalles: [`«${t.nombre}» y «${d}» dependen la una de la otra.`] };
    const e = estadoTabla(otra, ctx, [...pila, t.nombre]);
    if (e.nivel === "error") return { nivel: "error", texto: `Depende de «${d}», que tiene un error`, detalles: e.detalles };
  }
  if (conexion) detalles.push(`Conexión: ${conexion.mensaje}`);
  if (objeto) detalles.push(`Origen: ${objeto.mensaje}`);
  if (!cat?.cargada) return { nivel: "neutro", texto: t.unificacion ? "Unificación sin cargar" : "Sin datos cargados", detalles: [...detalles, "Pulsa «Actualizar datos» para cargarla."] };
  const avisos = [...cat.avisos, ...(cat.truncada ? ["Se cargó incompleta (límite de filas)."] : [])];
  const nivel = peor("ok", conexion?.nivel === "aviso" ? "aviso" : "ok", avisos.length ? "aviso" : "ok");
  return { nivel, texto: avisos.length ? "Datos con avisos" : `Datos disponibles · ${cat.filas.toLocaleString("es-ES")} filas`, detalles: [...avisos, ...detalles] };
}

/** La validación de la última carga para esta relación, si no ha cambiado desde entonces. */
export function cargadaDe(r: Relacion, estado: EstadoActualizacion | null): EstadoRelacionCargada | undefined {
  return estado?.relaciones?.find(e => claveRelacion(e) === claveRelacion(r) && (!e.cardinalidad || e.cardinalidad === r.cardinalidad));
}

/**
 * Valores repetidos que vio la última carga en las dos columnas de la relación, aunque desde entonces haya cambiado de sentido
 * o de cardinalidad: basta para saber al momento si la configuración nueva contradice los datos.
 */
export function observacionDe(r: Relacion, estado: EstadoActualizacion | null): { desde: number; hacia: number } | null {
  const e = estado?.relaciones?.find(x => parColumnas({ ...x, cardinalidad: "", direccion: "", activa: true }) === parColumnas(r));
  if (!e || e.duplicadosDesde === undefined || e.duplicadosHacia === undefined) return null;
  return claveRelacion(e) === claveRelacion(r) ? { desde: e.duplicadosDesde, hacia: e.duplicadosHacia } : { desde: e.duplicadosHacia, hacia: e.duplicadosDesde };
}

/** Estado de una relación: su validación al cargar, los problemas de estructura y los errores de sus tablas. */
export function estadoRelacion(r: Relacion, indice: number, problemas: Problema[], estadosTablas: Record<string, Estado>, estado: EstadoActualizacion | null): Estado {
  const e = cargadaDe(r, estado);
  const propios = problemasDe(problemas, indice);
  const detalles = propios.map(p => p.texto);
  const obs = e ? null : observacionDe(r, estado);
  let base: Estado;
  if (!estado?.cargado) base = { nivel: "neutro", texto: "Sin datos para validarla", detalles: ["Pulsa «Actualizar datos»."] };
  else if (obs && r.cardinalidad === "muchos-uno" && obs.hacia > 0)
    base = { nivel: "error", texto: "Cardinalidad incompatible", detalles: [`«${r.haciaTabla}[${r.haciaColumna}]» tiene ${obs.hacia.toLocaleString("es-ES")} valores repetidos: no puede ser el lado «uno».${obs.desde === 0 ? " Invierte la relación." : ""}`] };
  else if (obs && r.cardinalidad === "uno-uno" && (obs.desde > 0 || obs.hacia > 0))
    base = { nivel: "error", texto: "Cardinalidad incompatible", detalles: ["Para uno a uno las dos columnas deben tener valores únicos y en la última carga una tenía repetidos."] };
  else if (!e) base = { nivel: "neutro", texto: "Sin comprobar", detalles: [obs ? "Cambió desde la última carga; aquellos datos la admiten. Se valida al actualizar." : "Es nueva o cambió desde la última carga: se valida al actualizar los datos."] };
  else {
    const nivel: Nivel = e.nivel ?? (e.valida ? (e.huerfanas > 0 ? "aviso" : "ok") : "error");
    base = { nivel, texto: nivel === "error" ? "Relación inválida" : nivel === "aviso" ? "Válida, con avisos" : "Relación validada", detalles: e.mensaje ? [e.mensaje] : [] };
  }
  const afectadas = [r.desdeTabla, r.haciaTabla].filter(t => estadosTablas[t]?.nivel === "error");
  const porTablas: Nivel = afectadas.length ? "aviso" : "neutro";
  const nivel = peor(base.nivel, ...propios.map(p => p.nivel), porTablas);
  const texto = propios.find(p => p.nivel === nivel)?.titulo ?? (nivel === base.nivel ? base.texto : `Afectada por un error en «${afectadas[0]}»`);
  return { nivel, texto, detalles: [...detalles, ...base.detalles, ...afectadas.map(t => `La tabla «${t}» tiene un error.`)] };
}

/** Todo lo que hay que revisar en el modelo, de lo más grave a lo menos. */
export function listaProblemas(def: DefinicionModelo, estadosTablas: Record<string, Estado>, estadosRel: Estado[], estructurales: Problema[]): Problema[] {
  const res: Problema[] = [];
  for (const t of def.tablas) {
    const e = estadosTablas[t.nombre];
    if (e && (e.nivel === "error" || e.nivel === "aviso")) {
      const ref = e.detalles.flatMap(referenciasEn).find(x => igual(x.tabla, t.nombre) && x.columna);
      res.push({ nivel: e.nivel, titulo: `${t.nombre}: ${e.texto}`, texto: e.detalles.join(" "), objetivo: { tipo: "tabla", tabla: t.nombre, columna: ref?.columna } });
    }
  }
  def.relaciones.forEach((r, i) => {
    const e = estadosRel[i];
    if (e && (e.nivel === "error" || e.nivel === "aviso") && !estructurales.some(p => p.objetivo?.tipo === "relacion" && p.objetivo.indice === i && p.nivel === e.nivel))
      res.push({ nivel: e.nivel, titulo: `${r.desdeTabla}[${r.desdeColumna}] → ${r.haciaTabla}[${r.haciaColumna}]: ${e.texto}`, texto: e.detalles.join(" "), objetivo: { tipo: "relacion", indice: i } });
  });
  res.push(...estructurales);
  return res.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "error" ? -1 : b.nivel === "error" ? 1 : 0));
}
